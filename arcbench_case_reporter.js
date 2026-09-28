const fs = require('fs');

class ArcbenchCaseReporter {
  onTestEnd(test, result) {
    const path = process.env.ARCBENCH_CASE_PROGRESS_FILE;
    if (!path) return;
    const record = {
      file: test.location.file,
      title: test.titlePath().slice(1).join(' > '),
      status: result.status,
      duration_ms: result.duration,
      retry: result.retry,
    };
    fs.appendFileSync(path, JSON.stringify(record) + '\n');
  }
}

module.exports = ArcbenchCaseReporter;
