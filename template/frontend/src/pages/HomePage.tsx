import { EmptyState, PageContainer } from '../ui';

function HomePage() {
  return (
    <PageContainer className="min-h-screen">
      <EmptyState title="Application ready" description="Features will appear here as they are implemented." />
    </PageContainer>
  );
}

export default HomePage;
