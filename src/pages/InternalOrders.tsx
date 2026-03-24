import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { Truck as TruckIcon, Plus, Package, CheckCircle, X, XCircle, Eye } from 'lucide-react';
import InternalOrderPreparation from '../components/InternalOrderPreparation';
import InternalOrderDetails from '../components/InternalOrderDetails';

interface InternalOrder {
  id: string;
  order_number: string;
  status: string;
  requested_date: string;
  delivery_date: string | null;
  from_unit_id: string;
  to_unit_id: string;
  from_unit: { name: string };
  to_unit: { name: string };
}

interface Unit {
  id: string;
  name: string;
}

interface Product {
  id: string;
  name: string;
  code: string;
  unit: string;
}

interface OrderLine {
  product_id: string;
  quantity: number;
}

export default function InternalOrders() {
  const { profile } = useAuth();
  const [orders, setOrders] = useState<InternalOrder[]>([]);
  const [filteredOrders, setFilteredOrders] = useState<InternalOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [preparingOrderId, setPreparingOrderId] = useState<string | null>(null);
  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [units, setUnits] = useState<Unit[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [formData, setFormData] = useState({
    to_unit_id: '',
    delivery_date: '',
    notes: '',
  });
  const [orderLines, setOrderLines] = useState<OrderLine[]>([{ product_id: '', quantity: 0 }]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadOrders();
    loadUnits();
    loadProducts();
  }, [profile]);

  useEffect(() => {
    if (statusFilter === 'all') {
      setFilteredOrders(orders);
    } else {
      setFilteredOrders(orders.filter(order => order.status === statusFilter));
    }
  }, [orders, statusFilter]);

  const loadUnits = async () => {
    try {
      const { data } = await supabase
        .from('units')
        .select('id, name, type')
        .eq('type', 'cdp')
        .eq('active', true)
        .order('name');

      if (data) {
        setUnits(data);
      }
    } catch (err) {
      console.error('Error loading units:', err);
    }
  };

  const loadProducts = async () => {
    try {
      const { data } = await supabase
        .from('products')
        .select('id, name, code, unit')
        .eq('active', true)
        .eq('produced_in_cdp', true)
        .order('name');

      if (data) {
        setProducts(data);
      }
    } catch (err) {
      console.error('Error loading products:', err);
    }
  };

  const loadOrders = async () => {
    if (!profile?.unit_id) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('internal_orders')
        .select('*, from_unit:units!from_unit_id(name), to_unit:units!to_unit_id(name)')
        .or(`from_unit_id.eq.${profile.unit_id},to_unit_id.eq.${profile.unit_id}`)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Erro ao carregar encomendas internas:', error);
      } else if (data) {
        setOrders(data as any);
      }
    } catch (err) {
      console.error('Erro inesperado:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleReceiveOrder = async (orderId: string) => {
    if (!profile?.id) return;

    if (!confirm('Confirmar receção desta encomenda?')) return;

    try {
      const { data: orderPackages } = await supabase
        .from('internal_order_packages')
        .select('packaged_unit_id')
        .eq('order_id', orderId);

      const packageIds = orderPackages?.map(p => p.packaged_unit_id) || [];

      await supabase
        .from('packaged_units')
        .update({ status: 'received' })
        .in('id', packageIds);

      await supabase
        .from('internal_orders')
        .update({
          status: 'received',
          received_by: profile.id,
          received_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      await supabase.from('audit_logs').insert({
        user_id: profile.id,
        action: 'receive_internal_order',
        entity: 'internal_orders',
        entity_id: orderId,
        changes: { status: 'received' },
      });

      alert('Encomenda recebida com sucesso!');
      loadOrders();
    } catch (err) {
      console.error('Error receiving order:', err);
      alert('Erro ao receber encomenda');
    }
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      pending: 'bg-slate-100 text-slate-700',
      preparing: 'bg-yellow-100 text-yellow-700',
      shipped: 'bg-blue-100 text-blue-700',
      received: 'bg-green-100 text-green-700',
      cancelled: 'bg-red-100 text-red-700',
    };
    return colors[status] || 'bg-slate-100 text-slate-700';
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      pending: 'Pendente',
      preparing: 'Em Preparação',
      shipped: 'Expedida',
      received: 'Recebida',
      cancelled: 'Cancelada',
    };
    return labels[status] || status;
  };

  const canPrepare = (order: InternalOrder) => {
    return order.status === 'pending' && order.from_unit_id === profile?.unit_id;
  };

  const canShip = (order: InternalOrder) => {
    return order.status === 'preparing' && order.from_unit_id === profile?.unit_id;
  };

  const canReceive = (order: InternalOrder) => {
    return order.status === 'shipped' && order.to_unit_id === profile?.unit_id;
  };

  const canCancel = (order: InternalOrder) => {
    const isCDP = order.from_unit_id === profile?.unit_id;
    const isRestaurant = order.to_unit_id === profile?.unit_id;

    if (isCDP) {
      return ['pending', 'preparing', 'shipped', 'received'].includes(order.status);
    }

    if (isRestaurant) {
      return ['pending', 'preparing'].includes(order.status);
    }

    return false;
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!profile?.id) return;

    if (!confirm('Tem a certeza que pretende anular esta encomenda?')) return;

    try {
      const { data: orderPackages } = await supabase
        .from('internal_order_packages')
        .select('packaged_unit_id')
        .eq('order_id', orderId);

      const packageIds = orderPackages?.map(p => p.packaged_unit_id) || [];

      if (packageIds.length > 0) {
        await supabase
          .from('packaged_units')
          .update({ status: 'available' })
          .in('id', packageIds);
      }

      await supabase
        .from('internal_orders')
        .update({
          status: 'cancelled',
          cancelled_by: profile.id,
          cancelled_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      await supabase.from('audit_logs').insert({
        user_id: profile.id,
        action: 'cancel_internal_order',
        entity: 'internal_orders',
        entity_id: orderId,
        changes: { status: 'cancelled' },
      });

      alert('Encomenda anulada com sucesso!');
      loadOrders();
    } catch (err) {
      console.error('Error cancelling order:', err);
      alert('Erro ao anular encomenda');
    }
  };

  const handleAddLine = () => {
    setOrderLines([...orderLines, { product_id: '', quantity: 0 }]);
  };

  const handleRemoveLine = (index: number) => {
    if (orderLines.length > 1) {
      setOrderLines(orderLines.filter((_, i) => i !== index));
    }
  };

  const handleLineChange = (index: number, field: keyof OrderLine, value: string | number) => {
    const newLines = [...orderLines];
    newLines[index] = { ...newLines[index], [field]: value };
    setOrderLines(newLines);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!profile?.unit_id || !profile?.id) {
      alert('Utilizador não autenticado');
      return;
    }

    if (!formData.to_unit_id) {
      alert('Por favor selecione a unidade de destino');
      return;
    }

    if (orderLines.some(line => !line.product_id || line.quantity <= 0)) {
      alert('Por favor preencha todos os produtos e quantidades');
      return;
    }

    setSubmitting(true);

    try {
      const orderNumber = `${formData.to_unit_id.substring(0, 8)}-${profile.unit_id.substring(0, 8)}-${Date.now()}`;

      const { data: newOrder, error: orderError } = await supabase
        .from('internal_orders')
        .insert({
          order_number: orderNumber,
          from_unit_id: formData.to_unit_id, // CDP (quem envia)
          to_unit_id: profile.unit_id, // Restaurante (quem recebe)
          delivery_date: formData.delivery_date || null,
          notes: formData.notes || null,
          status: 'pending',
          requested_by: profile.id,
          requested_date: new Date().toISOString().split('T')[0],
        })
        .select()
        .single();

      if (orderError) throw orderError;

      const linesToInsert = orderLines.map(line => {
        const product = products.find(p => p.id === line.product_id);
        return {
          order_id: newOrder.id,
          product_id: line.product_id,
          quantity: line.quantity,
          unit: product?.unit || 'un',
        };
      });

      const { error: linesError } = await supabase
        .from('internal_order_lines')
        .insert(linesToInsert);

      if (linesError) throw linesError;

      await supabase.from('audit_logs').insert({
        user_id: profile.id,
        action: 'create_internal_order',
        entity: 'internal_orders',
        entity_id: newOrder.id,
        changes: { order_number: orderNumber },
      });

      alert('Encomenda criada com sucesso!');
      setShowCreateForm(false);
      setFormData({ to_unit_id: '', delivery_date: '', notes: '' });
      setOrderLines([{ product_id: '', quantity: 0 }]);
      loadOrders();
    } catch (err) {
      console.error('Error creating order:', err);
      alert('Erro ao criar encomenda');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-slate-600">A carregar encomendas...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-800">Encomendas Internas</h1>
          <p className="text-slate-600 mt-2">Encomendas dos restaurantes para o Centro de Produção</p>
        </div>
        <button
          onClick={() => setShowCreateForm(true)}
          className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition"
        >
          <Plus className="w-5 h-5" />
          <span>Nova Encomenda</span>
        </button>
      </div>

      <div className="mb-6 bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="flex items-center space-x-4">
          <label className="text-sm font-medium text-slate-700">Filtrar por estado:</label>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                statusFilter === 'all'
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Todas ({orders.length})
            </button>
            <button
              onClick={() => setStatusFilter('pending')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                statusFilter === 'pending'
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Pendentes ({orders.filter(o => o.status === 'pending').length})
            </button>
            <button
              onClick={() => setStatusFilter('preparing')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                statusFilter === 'preparing'
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Em Preparação ({orders.filter(o => o.status === 'preparing').length})
            </button>
            <button
              onClick={() => setStatusFilter('shipped')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                statusFilter === 'shipped'
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Expedidas ({orders.filter(o => o.status === 'shipped').length})
            </button>
            <button
              onClick={() => setStatusFilter('received')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                statusFilter === 'received'
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Recebidas ({orders.filter(o => o.status === 'received').length})
            </button>
            <button
              onClick={() => setStatusFilter('cancelled')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                statusFilter === 'cancelled'
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Anuladas ({orders.filter(o => o.status === 'cancelled').length})
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Nº Encomenda</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">De</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Para</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Estado</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Data Entrega</th>
                <th className="text-right px-6 py-4 text-sm font-semibold text-slate-700">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                    <TruckIcon className="w-12 h-12 mx-auto mb-4 text-slate-300" />
                    <p>{orders.length === 0 ? 'Sem encomendas internas' : 'Sem encomendas com este filtro'}</p>
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50 transition">
                    <td className="px-6 py-4">
                      <button
                        onClick={() => setViewingOrderId(order.id)}
                        className="font-mono text-sm font-medium text-blue-600 hover:text-blue-700 hover:underline"
                      >
                        {order.order_number}
                      </button>
                    </td>
                    <td className="px-6 py-4">{order.from_unit.name}</td>
                    <td className="px-6 py-4">{order.to_unit.name}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(order.status)}`}>
                        {getStatusLabel(order.status)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      {order.delivery_date ? new Date(order.delivery_date).toLocaleDateString('pt-PT') : '-'}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          onClick={() => setViewingOrderId(order.id)}
                          className="flex items-center space-x-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm rounded-lg transition"
                          title="Ver detalhes"
                        >
                          <Eye className="w-4 h-4" />
                          <span>Ver</span>
                        </button>
                        {canPrepare(order) && (
                          <button
                            onClick={() => setPreparingOrderId(order.id)}
                            className="flex items-center space-x-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg transition"
                          >
                            <Package className="w-4 h-4" />
                            <span>Preparar</span>
                          </button>
                        )}
                        {canShip(order) && (
                          <button
                            onClick={() => setPreparingOrderId(order.id)}
                            className="flex items-center space-x-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg transition"
                          >
                            <Package className="w-4 h-4" />
                            <span>Expedir</span>
                          </button>
                        )}
                        {canReceive(order) && (
                          <button
                            onClick={() => handleReceiveOrder(order.id)}
                            className="flex items-center space-x-1 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-sm rounded-lg transition"
                          >
                            <CheckCircle className="w-4 h-4" />
                            <span>Receber</span>
                          </button>
                        )}
                        {canCancel(order) && (
                          <button
                            onClick={() => handleCancelOrder(order.id)}
                            className="flex items-center space-x-1 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-sm rounded-lg transition"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>Anular</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {preparingOrderId && (
        <InternalOrderPreparation
          orderId={preparingOrderId}
          onClose={() => setPreparingOrderId(null)}
          onSuccess={() => {
            setPreparingOrderId(null);
            loadOrders();
          }}
        />
      )}

      {viewingOrderId && (
        <InternalOrderDetails
          orderId={viewingOrderId}
          onClose={() => setViewingOrderId(null)}
        />
      )}

      {showCreateForm && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-xl font-semibold text-slate-800">Nova Encomenda Interna</h2>
              <button
                onClick={() => setShowCreateForm(false)}
                className="p-2 hover:bg-slate-100 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitOrder} className="p-6">
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Enviar Para (CDP) *
                    </label>
                    <select
                      value={formData.to_unit_id}
                      onChange={(e) => setFormData({ ...formData, to_unit_id: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      required
                    >
                      <option value="">Selecione o CDP...</option>
                      {units.map((unit) => (
                        <option key={unit.id} value={unit.id}>
                          {unit.name}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-slate-500">Encomenda do restaurante para o Centro de Produção</p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Data de Entrega
                    </label>
                    <input
                      type="date"
                      value={formData.delivery_date}
                      onChange={(e) => setFormData({ ...formData, delivery_date: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Notas
                  </label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    rows={3}
                    placeholder="Notas adicionais..."
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-medium text-slate-700">
                      Produtos (Produzidos no CDP) *
                    </label>
                    <button
                      type="button"
                      onClick={handleAddLine}
                      className="flex items-center space-x-1 text-sm text-blue-600 hover:text-blue-700"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Adicionar Produto</span>
                    </button>
                  </div>
                  <p className="mb-4 text-xs text-slate-500">Apenas produtos marcados como produzidos no CDP</p>

                  <div className="space-y-3">
                    {orderLines.map((line, index) => (
                      <div key={index} className="flex items-center space-x-3">
                        <select
                          value={line.product_id}
                          onChange={(e) => handleLineChange(index, 'product_id', e.target.value)}
                          className="flex-1 px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          required
                        >
                          <option value="">Selecione o produto...</option>
                          {products.map((product) => (
                            <option key={product.id} value={product.id}>
                              {product.code} - {product.name}
                            </option>
                          ))}
                        </select>

                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={line.quantity || ''}
                          onChange={(e) => handleLineChange(index, 'quantity', parseFloat(e.target.value))}
                          className="w-32 px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder="Qtd"
                          required
                        />

                        {orderLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveLine(index)}
                            className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex justify-end space-x-3 mt-6 pt-6 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="px-4 py-2 text-slate-700 hover:bg-slate-100 rounded-lg transition"
                  disabled={submitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition disabled:opacity-50"
                  disabled={submitting}
                >
                  {submitting ? 'A criar...' : 'Criar Encomenda'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
