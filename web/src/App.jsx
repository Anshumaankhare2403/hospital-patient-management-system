import ToastContainer from './components/ToastContainer';
import { ToastProvider } from './context/ToastContext';
import DashboardPage from './pages/DashboardPage';

export default function App() {
  return (
    <ToastProvider>
      <DashboardPage />
      <ToastContainer />
    </ToastProvider>
  );
}
