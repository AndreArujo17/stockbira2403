import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { useNavigate } from 'react-router-dom';
import { Package, AlertTriangle, TrendingUp, Clock } from 'lucide-react';

interface DashboardStats {
  lowStockCount: number;
  expiringCount: number;
  pendingOrdersCount: number;
  todayProduction: number;
}

export default function Dashboard() {
  const { profile, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats>({
    lowStockCount: 0,
    expiringCount: 0,
    pendingOrdersCount: 0,
    todayProduction: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboardData();
  }, [profile?.unit_id]);

  const loadDashboardData = async () => {
    if (!profile) {
      return;
    }

    try {
      if (!profile.unit_id) {
        setLoading(false);
        return;
      }

      const today = new Date().toISOString().split('T')[0];
      const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const [expiringPackages, todayBatches, pendingOrders] = await Promise.all([
        supabase
          .from('packaged_units')
          .select('id, batch_id (expiry_date)')
          .eq('location_id', profile.unit_id)
          .in('status', ['in_stock', 'received'])
          .gte('batch_id.expiry_date', today)
          .lte('batch_id.expiry_date', sevenDaysFromNow),

        supabase
          .from('production_batches')
          .select('id')
          .eq('location_id', profile.unit_id)
          .eq('production_date', today),

        supabase
          .from('internal_orders')
          .select('id')
          .or(`from_unit_id.eq.${profile.unit_id},to_unit_id.eq.${profile.unit_id}`)
          .in('status', ['pending', 'preparing']),
      ]);

      setStats({
        lowStockCount: 0,
        expiringCount: expiringPackages.data?.length || 0,
        pendingOrdersCount: pendingOrders.data?.length || 0,
        todayProduction: todayBatches.data?.length || 0,
      });
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const statCards = [
    {
      name: 'A Expirar Brevemente',
      value: stats.expiringCount,
      icon: AlertTriangle,
      color: 'text-orange-600',
      bgColor: 'bg-orange-50',
      description: 'Itens a expirar em 7 dias',
    },
    {
      name: 'Encomendas Pendentes',
      value: stats.pendingOrdersCount,
      icon: Clock,
      color: 'text-blue-600',
      bgColor: 'bg-blue-50',
      description: 'Encomendas a aguardar ação',
    },
    {
      name: 'Produção Hoje',
      value: stats.todayProduction,
      icon: TrendingUp,
      color: 'text-green-600',
      bgColor: 'bg-green-50',
      description: 'Lotes produzidos hoje',
    },
    {
      name: 'Stock Total',
      value: '—',
      icon: Package,
      color: 'text-slate-600',
      bgColor: 'bg-slate-50',
      description: 'Unidades embaladas ativas',
    },
  ];

  if (authLoading || loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-slate-600">A carregar painel...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-800">Painel</h1>
        <p className="text-slate-600 mt-2">
          Bem-vindo, {profile?.full_name || profile?.email}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.name}
              className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 hover:shadow-md transition"
            >
              <div className="flex items-center justify-between mb-4">
                <div className={`p-3 rounded-lg ${card.bgColor}`}>
                  <Icon className={`w-6 h-6 ${card.color}`} />
                </div>
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-800 mb-1">
                  {card.value}
                </p>
                <p className="text-sm font-medium text-slate-700 mb-1">
                  {card.name}
                </p>
                <p className="text-xs text-slate-500">
                  {card.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h2 className="text-lg font-semibold text-slate-800 mb-4">
            Atividade Recente
          </h2>
          <p className="text-slate-500 text-sm">
            Registo de atividade em breve...
          </p>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h2 className="text-lg font-semibold text-slate-800 mb-4">
            Ações Rápidas
          </h2>
          <div className="space-y-2">
            <button
              onClick={() => navigate('/production')}
              className="w-full text-left px-4 py-3 bg-blue-50 hover:bg-blue-100 rounded-lg transition text-sm font-medium text-blue-700"
            >
              Criar Lote de Produção
            </button>
            <button
              onClick={() => navigate('/scanner')}
              className="w-full text-left px-4 py-3 bg-green-50 hover:bg-green-100 rounded-lg transition text-sm font-medium text-green-700"
            >
              Ler Código QR
            </button>
            <button
              onClick={() => navigate('/internal-orders')}
              className="w-full text-left px-4 py-3 bg-orange-50 hover:bg-orange-100 rounded-lg transition text-sm font-medium text-orange-700"
            >
              Criar Encomenda Interna
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
