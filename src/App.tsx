import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Login from './pages/Login';
import PasswordReset from './pages/PasswordReset';
import Dashboard from './pages/Dashboard';
import Production from './pages/Production';
import Packaging from './pages/Packaging';
import Stock from './pages/Stock';
import InternalOrders from './pages/InternalOrders';
import PurchaseOrders from './pages/PurchaseOrders';
import GoodsReceipts from './pages/GoodsReceipts';
import Scanner from './pages/Scanner';
import Products from './pages/Products';
import Suppliers from './pages/Suppliers';
import Users from './pages/Users';
import SMTPSettings from './pages/SMTPSettings';
import PriceAnalysis from './pages/PriceAnalysis';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/password-reset"
            element={
              <ProtectedRoute>
                <PasswordReset />
              </ProtectedRoute>
            }
          />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="production" element={<Production />} />
            <Route path="packaging" element={<Packaging />} />
            <Route path="stock" element={<Stock />} />
            <Route path="internal-orders" element={<InternalOrders />} />
            <Route path="purchase-orders" element={<PurchaseOrders />} />
            <Route path="goods-receipts" element={<GoodsReceipts />} />
            <Route path="scanner" element={<Scanner />} />
            <Route path="price-analysis" element={<PriceAnalysis />} />
            <Route path="products" element={<Products />} />
            <Route path="suppliers" element={<Suppliers />} />
            <Route path="users" element={<Users />} />
            <Route path="smtp-settings" element={<SMTPSettings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
