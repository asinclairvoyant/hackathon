#!/usr/bin/env python3
"""Run committed agent versions on an identical dependency-ordered leaf prefix."""
from __future__ import annotations

import argparse
import ast
from datetime import datetime, timezone
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import time

ROOT = Path(__file__).resolve().parents[1]
VERSIONS = {"v3.3": "261bedf", "v3.6.1": "ff72996"}


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def instrument(source: str, count: int, isolated: bool) -> str:
    """Add metrics, a leaf limit and shared transport recovery; preserve task gates."""
    if not isolated:
        lines = source.splitlines(keepends=True)
        additions = []
        for node in ast.walk(ast.parse(source)):
            if not isinstance(node, ast.Assign) or not isinstance(node.value, ast.Call):
                continue
            call = node.value.func
            if not isinstance(call, ast.Attribute) or call.attr != "run" or not isinstance(call.value, ast.Name):
                continue
            thread = call.value.id
            if thread not in {"test_thread", "implementation_thread", "review_thread"}:
                continue
            target = ast.unparse(node.targets[0])
            role = {"test_thread": "test", "implementation_thread": "implement", "review_thread": "test-review"}[thread]
            additions.append((node.end_lineno, " " * node.col_offset +
                f"_benchmark_metrics({target}, {role!r}, {thread}.id, module.node_id)\n"))
        for index, line in sorted(additions, reverse=True):
            lines.insert(index, line)
        source = "".join(lines)
        assert len(additions) >= 3, "No SDK metrics sites found"
        for thread in ('test_thread', 'implementation_thread', 'review_thread'):
            source = source.replace(thread + '.run(', '_benchmark_run_with_transport_recovery(' + thread + ', ')
    helper = '''
from agent_transport import run_with_transport_recovery as _benchmark_run_with_transport_recovery

def _benchmark_metrics(result, role, thread_id, node_id):
    usage = getattr(result, "usage", None)
    usage = usage.total.model_dump(by_alias=True) if usage is not None else None
    print(f"[codex][agent-metrics] role={role} thread_id={thread_id} node_id={node_id} "
          f"duration_ms={getattr(result, 'duration_ms', None)} usage={json.dumps(usage)}", flush=True)

_benchmark_original_loader = load_root_modules
def load_root_modules(requirements_dir):
    from dataclasses import replace
    modules = _benchmark_original_loader(requirements_dir)[:COUNT]
    if len(modules) != COUNT:
        raise ValueError("Not enough requirement leaves for benchmark")
    selected = {module.node_id for module in modules}
    for module in modules:
        prerequisites = getattr(module, "prerequisite_ids", ())
        if any(node_id not in selected for node_id in prerequisites):
            raise ValueError(f"Benchmark prefix omits prerequisites for {module.node_id}")
    print("[benchmark] Selected leaves: " + json.dumps([module.node_id for module in modules]), flush=True)
    return [replace(module, index=index, total=COUNT) for index, module in enumerate(modules, 1)]

'''.replace("COUNT", str(count))
    marker = 'if __name__ == "__main__":'
    assert source.count(marker) == 1
    return source.replace(marker, helper + marker)


def prepare(args):
    target = Path(args.output).resolve()
    target.mkdir(parents=True, exist_ok=False)
    requirements = Path(args.requirements).resolve()
    shutil.copytree(requirements, target / "requirements")
    config = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "leaves": args.leaves, "requirements": str(requirements),
        "requirements_sha256": hashlib.sha256((requirements / "requirements.yaml").read_bytes()).hexdigest(),
        "image": args.image, "env_file": str(Path(args.env_file).resolve()),
        "local_submit": str(Path(args.local_submit).resolve()),
        "cpus": args.cpus, "memory": args.memory,
        "shared_transport_recovery": {"retries": 2,
            "source_sha256": hashlib.sha256((ROOT / 'agent_transport.py').read_bytes()).hexdigest()},
        "versions": {}, "order": list(VERSIONS),
    }
    for version, revision in VERSIONS.items():
        commit = subprocess.check_output(["git", "rev-parse", revision], cwd=ROOT, text=True).strip()
        source_dir = target / version / "submission"
        source_dir.mkdir(parents=True)
        archive = subprocess.check_output(["git", "archive", commit], cwd=ROOT)
        with tarfile.open(fileobj=io.BytesIO(archive)) as bundle:
            bundle.extractall(source_dir, filter="data")
        path = source_dir / "main.py"
        original = path.read_text()
        path.write_text(instrument(original, args.leaves, version != "v3.3"))
        shutil.copy2(ROOT / 'agent_transport.py', source_dir / 'agent_transport.py')
        if version != "v3.3":
            path = source_dir / "agent_isolation.py"
            source = path.read_text()
            old = 'role={self.role} duration_ms='
            assert source.count(old) == 1
            path.write_text(source.replace(old, 'role={self.role} thread_id={self.process.pid} duration_ms='))
            worker = source_dir / 'agent_worker.py'
            source = worker.read_text()
            if 'from agent_transport import run_with_transport_recovery\n' not in source:
                source = source.replace('from main import _codex_config\n',
                    'from main import _codex_config\nfrom agent_transport import run_with_transport_recovery\n')
            worker.write_text(source.replace('result = thread.run(request["prompt"])',
                'result = run_with_transport_recovery(thread, request["prompt"])'))
        for path in source_dir.glob("*.py"):
            ast.parse(path.read_text())
        config["versions"][version] = {"commit": commit, "original_main_sha256": hashlib.sha256(original.encode()).hexdigest()}
    shutil.copy2(Path(__file__).with_name("benchmark_container.py"), target / "benchmark_container.py")
    write_json(target / "config.json", config)
    print(target)


def meter_module(path):
    spec = importlib.util.spec_from_file_location("benchmark_local_submit", path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def preflight(target, config):
    baseline = target / 'baseline'
    if not (baseline / 'preflight.json').exists():
        if not baseline.exists():
            shutil.copytree(target / config['order'][0] / 'submission/template', baseline)
        print('Validating starter dependencies and frontend build before model calls...', flush=True)
        command = ['docker', 'run', '--rm', '--user', f'{os.getuid()}:{os.getgid()}',
            '--cpus', str(config['cpus']), '--memory', config['memory'],
            '--mount', f'type=bind,source={baseline},target=/baseline',
            '--mount', f'type=bind,source={Path(__file__).with_name("benchmark_preflight.py")},target=/preflight.py,readonly',
            '--env', 'HOME=/tmp/arcbench-home',
            '--env', 'ARCBENCH_BENCHMARK_NPM_REGISTRY=' + os.environ.get('ARCBENCH_BENCHMARK_NPM_REGISTRY', 'https://registry.npmjs.org/'),
            '--entrypoint', 'python3', config['image_id'], '/preflight.py']
        with (baseline / 'preflight.log').open('w') as log:
            subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, check=True)
    validation = json.loads((baseline / 'preflight.json').read_text())
    if validation.get('status') != 'passed':
        raise ValueError('Dependency preflight did not pass')
    for version in config['order']:
        for directory in ('backend', 'frontend'):
            reference = baseline / directory
            template = target / version / 'submission/template' / directory
            if json.loads((reference / 'package.json').read_text()) != json.loads((template / 'package.json').read_text()):
                raise ValueError(f'Cannot share a dependency baseline: {version}/{directory} manifests differ')
            actual_hash = hashlib.sha256((reference / 'package-lock.json').read_bytes()).hexdigest()
            if actual_hash != validation['projects'][directory]['package_lock_sha256']:
                raise ValueError(f'Validated dependency baseline changed: {directory}')
            shutil.copy2(reference / 'package-lock.json', template / 'package-lock.json')
    config['dependency_preflight'] = validation
    write_json(target / 'config.json', config)


def summarize(run_dir):
    path = run_dir / "agent.log"
    lines = path.read_text(errors="replace").splitlines() if path.exists() else []
    threads, roles, metrics_count, missing = {}, {}, 0, 0
    completed = []
    for line in lines:
        if "[codex] Checkpointed " in line:
            match = re.search(r"Checkpointed (\S+)", line)
            if match and match[1] not in completed:
                completed.append(match[1])
        if "[codex][agent-metrics]" not in line:
            continue
        match = re.search(r"role=(\S+) thread_id=(\S+).*?duration_ms=(\S+) usage=(.*)$", line)
        if not match:
            continue
        metrics_count += 1
        role, thread_id, duration, raw = match.groups()
        bucket = roles.setdefault(role, {"calls": 0, "duration_seconds": 0, "tokens": {}})
        bucket["calls"] += 1
        bucket["duration_seconds"] += float(duration) / 1000 if duration not in {"None", "null"} else 0
        usage = json.loads(raw)
        if usage is None:
            missing += 1
            continue
        # SDK usage.total is cumulative for this persistent thread. Count deltas.
        previous = threads.get(thread_id, {})
        for key, value in usage.items():
            if isinstance(value, int):
                delta = value - previous.get(key, 0)
                if delta < 0:
                    raise ValueError(f"Cumulative token counter decreased for {thread_id}: {key}")
                bucket["tokens"][key] = bucket["tokens"].get(key, 0) + delta
        threads[thread_id] = usage
    tokens = {}
    for bucket in roles.values():
        for key, value in bucket["tokens"].items():
            tokens[key] = tokens.get(key, 0) + value
        bucket["duration_seconds"] = round(bucket["duration_seconds"], 3)
    result = {"completed_leaf_ids": completed, "completed_leaves": len(completed),
        "sdk_metrics_calls": metrics_count, "sdk_missing_usage_calls": missing,
        "sdk_tokens": tokens if metrics_count and missing == 0 else None,
        "sdk_roles": roles, "sdk_cumulative_model_seconds": round(sum(b["duration_seconds"] for b in roles.values()), 3)}
    execution = run_dir / "agent-execution.json"
    if execution.exists():
        result.update(json.loads(execution.read_text()))
    elif (run_dir / "container.json").exists():
        result["status"] = "running"
    meter = run_dir / "meter.json"
    if meter.exists():
        result["meter"] = json.loads(meter.read_text())
    failure = [line for line in lines if "[codex][failure]" in line or "[codex][run-failed]" in line or "RuntimeError:" in line]
    result["failure_reason"] = failure[-1] if failure else None
    write_json(run_dir / "summary.json", result)
    return result


def report(target):
    config = json.loads((target / "config.json").read_text())
    results = {version: summarize(target / version) for version in config["order"]}
    write_json(target / "comparison.json", {"config": config, "results": results})
    rows = ["# " + " / ".join(config['order']) + " 实测对比", "", f"相同 spreadsheet 需求，依赖排序前 {config['leaves']} 个叶节点；每版各一次，顺序运行。", "",
        "| 版本 | 完成节点 | 状态 | 端到端秒数 | SDK 总 token | 输入 token | 缓存输入 token | 输出 token | Meter token |", "|---|---:|---|---:|---:|---:|---:|---:|---:|"]
    for version, r in results.items():
        tokens = r["sdk_tokens"] or {}
        values = [version, f"{r['completed_leaves']}/{config['leaves']}", r.get("status", "pending"), r.get("duration_seconds"),
            tokens.get("totalTokens"), tokens.get("inputTokens"), tokens.get("cachedInputTokens"), tokens.get("outputTokens"), r.get("meter", {}).get("token_count")]
        rows.append("| " + " | ".join("—" if v is None else str(v) for v in values) + " |")
    rows += ["", "两版使用相同的已验证依赖锁和有限次数的同会话连接恢复；比较的是这些共同修复后的版本编排，非未经修改的发布版。" if config.get('shared_transport_recovery') else "原始失败运行保留供故障排查。",
        "耗时包含 agent 的初始化、模型调用、构建、测试、修复和 checkpoint；不含 Docker 启动或额外平台部署。",
        "SDK usage.total 按线程作差，避免将修复及提交轮次的累计 token 重复相加。缓存输入已计入输入 token，推理 token 已计入输出 token。",
        f"含并发调用的模型累计秒数不等同于端到端耗时。未完成全部 {config['leaves']} 个节点的运行不能作为完整任务速度比较。",
        "SDK 模型耗时只累计成功返回的 turn；失败 turn 和恢复等待计入端到端耗时。SDK 未返回的用量可能缺失，Meter 用作辅助核对。",
        "Meter 差值是同一 API key 的账户统计；其他同时使用该 key 的调用会影响这个辅助指标。单次运行不消除随机性和缓存状态差异。", ""]
    for version, r in results.items():
        if r.get("failure_reason"):
            rows += [f"{version} 失败原因：`{r['failure_reason']}`", ""]
    (target / "comparison.md").write_text("\n".join(rows))
    return results


def run(args):
    target = Path(args.output).resolve()
    config = json.loads((target / "config.json").read_text())
    local = meter_module(config["local_submit"])
    env_file = config["env_file"]
    key = local.read_environment_value(env_file, "OPENAI_API_KEY")
    model = local.read_environment_value(env_file, "MODEL")
    if not key or not model:
        raise ValueError("OPENAI_API_KEY and MODEL are required in the existing env file")
    config["model"] = model
    config["status"] = "preflighting"
    config["image_id"] = subprocess.check_output(["docker", "image", "inspect", "--format", "{{.Id}}", config["image"]], text=True).strip()
    write_json(target / "config.json", config)
    try:
        preflight(target, config)
    except Exception as error:
        config['status'] = 'preflight_failed'
        config['preflight_error'] = str(error)
        write_json(target / 'config.json', config)
        report(target)
        raise
    config['status'] = 'running'
    write_json(target / 'config.json', config)
    meter_url = local.read_environment_value(env_file, "ARCBENCH_METER_BASE_URL") or local.DEFAULT_METER_BASE_URL
    client = local.MeterUsageClient(meter_url, key)
    for version in config["order"]:
        run_dir = target / version
        if (run_dir / "agent-execution.json").exists():
            print(f"Skipping completed {version}", flush=True)
            continue
        baseline = None
        meter_errors = []
        try:
            baseline = client.capture()
        except local.MeterUsageError as error:
            meter_errors.append(str(error))
        name = "agent-bench-" + target.name.lower().replace("_", "-") + "-" + version.replace(".", "-")
        command = ["docker", "run", "--rm", "--init", "--name", name,
            "--user", f"{os.getuid()}:{os.getgid()}",
            "--cpus", str(config["cpus"]), "--memory", config["memory"],
            "--mount", f"type=bind,source={run_dir},target=/workspace",
            "--mount", f"type=bind,source={target / 'requirements'},target=/requirements,readonly",
            "--mount", f"type=bind,source={target / 'benchmark_container.py'},target=/benchmark_container.py,readonly",
            "--env-file", env_file, "--env", f"BENCHMARK_VERSION={version}",
            "--env", "HOME=/tmp/arcbench-home", "--env", "npm_config_cache=/tmp/arcbench-npm-cache",
            "--env", f"ARCBENCH_MODEL_TRANSPORT_RETRIES={config['shared_transport_recovery']['retries']}",
            "--entrypoint", "python3", config["image_id"], "/benchmark_container.py"]
        print(f"Starting {version}: {config['leaves']} leaves, model={model}, container={name}", flush=True)
        write_json(run_dir / "container.json", {"name": name, "started_at": datetime.now(timezone.utc).isoformat()})
        with (run_dir / "container.log").open("w") as log:
            completed = subprocess.run(command, stdout=log, stderr=subprocess.STDOUT)
        write_json(run_dir / "container-result.json", {"exit_code": completed.returncode})
        if not (run_dir / "agent-execution.json").exists():
            write_json(run_dir / "agent-execution.json", {"status": "container_failed", "exit_code": completed.returncode, "duration_seconds": None})
        meter_result = {"token_count": None, "token_cost": None, "currency": None}
        if baseline is not None:
            try:
                end = client.capture(wait_for_settlement=True, query_start=baseline.query_start)
                delta = client.delta(baseline, end)
                meter_result.update(token_count=delta.token_count, token_cost=float(delta.cost), currency=delta.currency)
            except local.MeterUsageError as error:
                meter_errors.append(str(error))
        meter_result["errors"] = meter_errors
        write_json(run_dir / "meter.json", meter_result)
        results = report(target)
        print(json.dumps({version: results[version]}, ensure_ascii=False), flush=True)
    config["status"] = "finished"
    write_json(target / "config.json", config)
    report(target)
    print(f"Comparison: {target / 'comparison.md'}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    prepare_parser = commands.add_parser("prepare")
    prepare_parser.add_argument("--output", required=True)
    prepare_parser.add_argument("--requirements", required=True)
    prepare_parser.add_argument("--env-file", required=True)
    prepare_parser.add_argument("--local-submit", required=True)
    prepare_parser.add_argument("--leaves", type=int, default=10)
    prepare_parser.add_argument("--image", default="arcbench-local-submit:latest")
    prepare_parser.add_argument("--cpus", type=float, default=2)
    prepare_parser.add_argument("--memory", default="4g")
    for command in ("run", "report"):
        sub = commands.add_parser(command)
        sub.add_argument("--output", required=True)
    args = parser.parse_args()
    if args.command == "prepare":
        if args.leaves < 1:
            parser.error("--leaves must be positive")
        prepare(args)
    elif args.command == "run":
        run(args)
    else:
        print(json.dumps(report(Path(args.output).resolve()), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
