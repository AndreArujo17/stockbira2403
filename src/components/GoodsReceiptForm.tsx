import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { X, Plus, Trash2, AlertTriangle } from 'lucide-react';
import type { GoodsReceiptLine, PurchaseOrderForReceipt } from '../types/goods-receipts';

interface Supplier {
  id: string;
  name: string;
}

interface GoodsReceiptFormProps {
  onClose: () => void;
  onSuccess: () => void;
}

export default function GoodsReceiptForm({ onClose, onSuccess }: GoodsReceiptFormProps) {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [receiptType, setReceiptType] = useState<'with_order' | 'without_order'>('with_order');
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderForReceipt[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [receivedAt, setReceivedAt] = useState(new Date().toISOString().slice(0, 16));
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<GoodsReceiptLine[]>([]);

  useEffect(() => {
    if (receiptType === 'with_order') {
      loadPurchaseOrders();
    } else {
      loadSuppliers();
    }
  }, [receiptType, profile]);

  useEffect(() => {
    if (selectedOrderId) {
      loadOrderLines();
    }
  }, [selectedOrderId]);

  const loadPurchaseOrders = async () => {
    if (!profile?.unit_id) return;

    const { data, error } = await supabase
      .from('purchase_orders')
      .select(`
        id, order_number, supplier_id,
        suppliers(name),
        purchase_order_lines(
          id, product_id, quantity, unit,
          products(code, name, unit)
        )
      `)
      .eq('unit_id', profile.unit_id)
      .in('status', ['sent', 'confirmed', 'partially_received'])
      .order('order_date', { ascending: false });

    if (!error && data) {
      setPurchaseOrders(data as any);
    }
  };

  const loadSuppliers = async () => {
    if (!profile?.unit_id) return;

    const { data, error } = await supabase
      .from('suppliers')
      .select(`
        id, name,
        supplier_units!inner(unit_id)
      `)
      .eq('active', true)
      .eq('supplier_units.unit_id', profile.unit_id)
      .order('name');

    if (!error && data) {
      setSuppliers(data.map(s => ({ id: s.id, name: s.name })));
    }
  };

  const loadOrderLines = () => {
    const order = purchaseOrders.find(o => o.id === selectedOrderId);
    if (!order || !order.purchase_order_lines) return;

    setSelectedSupplierId(order.supplier_id);
    setLines(order.purchase_order_lines.map(line => ({
      product_id: line.product_id,
      order_line_id: line.id,
      qty_ordered: line.quantity,
      qty_received: line.quantity,
      unit: line.unit,
      unit_price: 0,
      batch_code: '',
      expiry_date: '',
      notes: '',
      product_name: line.products.name,
      product_code: line.products.code
    })));
  };

  const addLine = () => {
    setLines([...lines, {
      product_id: '',
      qty_ordered: null,
      qty_received: 0,
      unit: 'kg',
      unit_price: 0,
      batch_code: '',
      expiry_date: '',
      notes: ''
    }]);
  };

  const removeLine = (index: number) => {
    if (lines.length > 1) {
      setLines(lines.filter((_, i) => i !== index));
    }
  };

  const updateLine = (index: number, field: keyof GoodsReceiptLine, value: any) => {
    const newLines = [...lines];
    newLines[index] = { ...newLines[index], [field]: value };
    setLines(newLines);
  };

  const validateForm = () => {
    if (receiptType === 'with_order' && !selectedOrderId) {
      alert('Selecione uma encomenda');
      return false;
    }

    if (receiptType === 'without_order' && !selectedSupplierId) {
      alert('Selecione um fornecedor');
      return false;
    }

    if (!receivedAt) {
      alert('Defina a data e hora de receção');
      return false;
    }

    const validLines = lines.filter(line => line.product_id && line.qty_received > 0);
    if (validLines.length === 0) {
      alert('Adicione pelo menos um produto recebido');
      return false;
    }

    const missingBatch = validLines.some(line => !line.batch_code);
    if (missingBatch) {
      alert('Todos os produtos devem ter código de lote');
      return false;
    }

    const missingExpiry = validLines.some(line => !line.expiry_date);
    if (missingExpiry) {
      alert('Todos os produtos devem ter data de validade');
      return false;
    }

    const missingPrice = validLines.some(line => !line.unit_price || line.unit_price <= 0);
    if (missingPrice) {
      alert('Todos os produtos devem ter preço unitário');
      return false;
    }

    return true;
  };

  const handleSubmit = async () => {
    if (!validateForm() || !profile?.id || !profile?.unit_id) return;

    setLoading(true);
    try {
      const validLines = lines.filter(line => line.product_id && line.qty_received > 0);

      const { data: receiptNumber, error: numberError } = await supabase.rpc('generate_receipt_number');
      if (numberError) throw numberError;

      const { data: newReceipt, error: receiptError } = await supabase
        .from('goods_receipts')
        .insert({
          receipt_number: receiptNumber,
          purchase_order_id: receiptType === 'with_order' ? selectedOrderId : null,
          unit_id: profile.unit_id,
          supplier_id: selectedSupplierId,
          received_by: profile.id,
          received_at: receivedAt,
          notes: notes || null
        })
        .select()
        .single();

      if (receiptError || !newReceipt) throw receiptError;

      const { error: linesError } = await supabase
        .from('goods_receipt_lines')
        .insert(validLines.map(line => ({
          receipt_id: newReceipt.id,
          product_id: line.product_id,
          order_line_id: line.order_line_id || null,
          qty_ordered: line.qty_ordered,
          qty_received: line.qty_received,
          unit: line.unit,
          unit_price: line.unit_price,
          batch_code: line.batch_code,
          expiry_date: line.expiry_date,
          notes: line.notes || null
        })));

      if (linesError) throw linesError;

      for (const line of validLines) {
        await supabase.rpc('update_stock_on_receipt', {
          p_product_id: line.product_id,
          p_unit_id: profile.unit_id,
          p_quantity: line.qty_received,
          p_unit: line.unit
        });

        await supabase.from('product_price_history').insert({
          product_id: line.product_id,
          unit_id: profile.unit_id,
          supplier_id: selectedSupplierId,
          receipt_id: newReceipt.id,
          unit_price: line.unit_price,
          unit: line.unit,
          recorded_by: profile.id
        });
      }

      if (receiptType === 'with_order' && selectedOrderId) {
        const order = purchaseOrders.find(o => o.id === selectedOrderId);
        if (order) {
          const allReceived = order.purchase_order_lines.every(orderLine => {
            const receivedLine = validLines.find(l => l.order_line_id === orderLine.id);
            return receivedLine && receivedLine.qty_received >= orderLine.quantity;
          });

          await supabase
            .from('purchase_orders')
            .update({
              status: allReceived ? 'received' : 'partially_received'
            })
            .eq('id', selectedOrderId);
        }
      }

      await supabase.from('audit_logs').insert({
        user_id: profile.id,
        action: 'create_goods_receipt',
        entity: 'goods_receipts',
        entity_id: newReceipt.id,
        changes: { receipt_number: receiptNumber, lines: validLines.length }
      });

      alert('Receção registada com sucesso');
      onSuccess();
    } catch (err) {
      console.error('Erro ao registar receção:', err);
      alert('Erro ao registar receção');
    } finally {
      setLoading(false);
    }
  };

  const getMissingItems = () => {
    if (receiptType !== 'with_order' || !selectedOrderId) return [];

    const order = purchaseOrders.find(o => o.id === selectedOrderId);
    if (!order) return [];

    return order.purchase_order_lines.filter(orderLine => {
      const receivedLine = lines.find(l => l.order_line_id === orderLine.id);
      return !receivedLine || receivedLine.qty_received < orderLine.quantity;
    }).map(orderLine => {
      const receivedLine = lines.find(l => l.order_line_id === orderLine.id);
      const missing = orderLine.quantity - (receivedLine?.qty_received || 0);
      return {
        code: orderLine.products.code,
        name: orderLine.products.name,
        ordered: orderLine.quantity,
        received: receivedLine?.qty_received || 0,
        missing: missing
      };
    });
  };

  const missingItems = getMissingItems();

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl max-w-6xl w-full max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-slate-800">Registar Receção de Mercadoria</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="flex space-x-4 mb-6">
            <button
              onClick={() => setReceiptType('with_order')}
              className={`flex-1 py-3 px-4 rounded-lg font-medium transition ${
                receiptType === 'with_order'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Com Encomenda
            </button>
            <button
              onClick={() => setReceiptType('without_order')}
              className={`flex-1 py-3 px-4 rounded-lg font-medium transition ${
                receiptType === 'without_order'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Sem Encomenda
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {receiptType === 'with_order' ? (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Encomenda *
                </label>
                <select
                  required
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="">Selecione a encomenda</option>
                  {purchaseOrders.map((order) => (
                    <option key={order.id} value={order.id}>
                      {order.order_number} - {order.suppliers.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Fornecedor *
                </label>
                <select
                  required
                  value={selectedSupplierId}
                  onChange={(e) => setSelectedSupplierId(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="">Selecione o fornecedor</option>
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Data e Hora de Receção *
              </label>
              <input
                type="datetime-local"
                required
                value={receivedAt}
                onChange={(e) => setReceivedAt(e.target.value)}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>

          {missingItems.length > 0 && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <div className="flex items-start space-x-2">
                <AlertTriangle className="w-5 h-5 text-yellow-600 mt-0.5" />
                <div className="flex-1">
                  <h4 className="font-semibold text-yellow-800 mb-2">Produtos em Falta ou Parciais</h4>
                  <div className="space-y-1">
                    {missingItems.map((item, i) => (
                      <p key={i} className="text-sm text-yellow-700">
                        {item.code} - {item.name}: Encomendado {item.ordered}, Recebido {item.received},
                        <strong> Em falta {item.missing}</strong>
                      </p>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-800">Produtos Recebidos</h3>
              {receiptType === 'without_order' && (
                <button
                  type="button"
                  onClick={addLine}
                  className="flex items-center space-x-2 text-blue-600 hover:text-blue-700"
                >
                  <Plus className="w-5 h-5" />
                  <span>Adicionar Produto</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              {lines.map((line, index) => (
                <div key={index} className="p-4 bg-slate-50 rounded-lg">
                  <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Produto
                      </label>
                      <p className="text-sm font-medium text-slate-800">
                        {line.product_code} - {line.product_name}
                      </p>
                    </div>

                    {line.qty_ordered !== null && (
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Qtd. Encomendada
                        </label>
                        <p className="text-sm font-medium text-slate-600">
                          {line.qty_ordered} {line.unit}
                        </p>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Qtd. Recebida *
                      </label>
                      <input
                        type="number"
                        required
                        min="0"
                        step="0.01"
                        value={line.qty_received}
                        onChange={(e) => updateLine(index, 'qty_received', parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Preço Unit. (€) *
                      </label>
                      <input
                        type="number"
                        required
                        min="0.01"
                        step="0.01"
                        value={line.unit_price || ''}
                        onChange={(e) => updateLine(index, 'unit_price', parseFloat(e.target.value) || 0)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Lote *
                      </label>
                      <input
                        type="text"
                        required
                        value={line.batch_code}
                        onChange={(e) => updateLine(index, 'batch_code', e.target.value)}
                        placeholder="Lote fornecedor"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Validade *
                      </label>
                      <input
                        type="date"
                        required
                        value={line.expiry_date}
                        onChange={(e) => updateLine(index, 'expiry_date', e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-end space-x-3">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Notas
                      </label>
                      <input
                        type="text"
                        value={line.notes}
                        onChange={(e) => updateLine(index, 'notes', e.target.value)}
                        placeholder="Observações sobre este produto..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    {receiptType === 'without_order' && (
                      <button
                        type="button"
                        onClick={() => removeLine(index)}
                        disabled={lines.length === 1}
                        className="p-2 text-red-600 hover:text-red-700 disabled:text-slate-400"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Notas Gerais
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="Observações sobre a receção..."
            />
          </div>
        </div>

        <div className="sticky bottom-0 bg-slate-50 border-t border-slate-200 px-6 py-4 flex items-center justify-end space-x-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-slate-700 hover:bg-slate-200 rounded-lg transition"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition disabled:bg-blue-400"
          >
            {loading ? 'A registar...' : 'Registar Receção'}
          </button>
        </div>
      </div>
    </div>
  );
}
