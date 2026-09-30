import { Route, Routes } from 'react-router-dom';
import HomePage from './pages/HomePage';
import { ToastProvider } from './ui';

function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route path="/" element={<HomePage />} />
      </Routes>
    </ToastProvider>
  );
}

export default App;
