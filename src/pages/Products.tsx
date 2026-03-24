import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Package, Plus, X, CreditCard as Edit, Trash2 } from 'lucide-react';

interface Product {
  id: string;
  code: string;
  name: string;
  unit: string;
  shelf_life_days: number | null;
  storage_type: string | null;
  produced_in_cdp: boolean;
  purchasable: boolean;
  active: boolean;
  packaging_unit_type: string;
  standard_package_quantity: number;
  allow_remainder_package: boolean;
}

interface ProductFormData {
  code: string;
  name: string;
  unit: string;
  shelf_life_days: string;
  storage_type: string;
  produced_in_cdp: boolean;
  purchasable: boolean;
  packaging_unit_type: string;
  standard_package_quantity: string;
  allow_remainder_package: boolean;
}

export default function Products() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formData, setFormData] = useState<ProductFormData>({
    code: '',
    name: '',
    unit: 'kg',
    shelf_life_days: '',
    storage_type: 'refrigerated',
    produced_in_cdp: false,
    purchasable: false,
    packaging_unit_type: 'kg',
    standard_package_quantity: '1',
    allow_remainder_package: true,
  });

  useEffect(() => {
    loadProducts();
  }, []);

  const loadProducts = async () => {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('name');

      if (error) {
        console.error('Erro ao carregar produtos:', error);
      } else if (data) {
        setProducts(data);
      }
    } catch (err) {
      console.error('Erro inesperado:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    try {
      const productData = {
        code: formData.code,
        name: formData.name,
        unit: formData.unit,
        shelf_life_days: formData.shelf_life_days ? parseInt(formData.shelf_life_days) : null,
        storage_type: formData.storage_type,
        produced_in_cdp: formData.produced_in_cdp,
        purchasable: formData.purchasable,
        packaging_unit_type: formData.packaging_unit_type,
        standard_package_quantity: formData.standard_package_quantity ? parseFloat(formData.standard_package_quantity) : 1,
        allow_remainder_package: formData.allow_remainder_package,
      };

      if (editingProduct) {
        const { data, error } = await supabase
          .from('products')
          .update(productData)
          .eq('id', editingProduct.id)
          .select();

        if (error) {
          console.error('Erro ao atualizar produto:', error);
          alert('Erro ao atualizar produto: ' + error.message);
        } else if (data) {
          setProducts(products.map(p => p.id === editingProduct.id ? data[0] : p));
          resetForm();
        }
      } else {
        const { data, error } = await supabase
          .from('products')
          .insert([{ ...productData, active: true }])
          .select();

        if (error) {
          console.error('Erro ao criar produto:', error);
          alert('Erro ao criar produto: ' + error.message);
        } else if (data) {
          setProducts([...products, ...data]);
          resetForm();
        }
      }
    } catch (err) {
      console.error('Erro inesperado:', err);
      alert('Erro inesperado ao guardar produto');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (product: Product) => {
    setEditingProduct(product);
    setFormData({
      code: product.code,
      name: product.name,
      unit: product.unit,
      shelf_life_days: product.shelf_life_days?.toString() || '',
      storage_type: product.storage_type || 'refrigerated',
      produced_in_cdp: product.produced_in_cdp,
      purchasable: product.purchasable,
      packaging_unit_type: product.packaging_unit_type || 'kg',
      standard_package_quantity: product.standard_package_quantity?.toString() || '1',
      allow_remainder_package: product.allow_remainder_package,
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string, productName: string) => {
    const confirmMsg = `Tem a certeza que deseja eliminar o produto "${productName}"?\n\nATENÇÃO: Esta ação irá eliminar permanentemente:\n- Todos os lotes de produção\n- Todas as embalagens\n- Todas as linhas de encomenda associadas\n- Todo o histórico de preços\n\nEsta ação não pode ser desfeita!`;

    if (!confirm(confirmMsg)) return;

    try {
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Erro ao eliminar produto:', error);
        alert('Erro ao eliminar produto: ' + error.message);
      } else {
        setProducts(products.filter(p => p.id !== id));
      }
    } catch (err) {
      console.error('Erro inesperado:', err);
      alert('Erro inesperado ao eliminar produto');
    }
  };

  const resetForm = () => {
    setShowModal(false);
    setEditingProduct(null);
    setFormData({
      code: '',
      name: '',
      unit: 'kg',
      shelf_life_days: '',
      storage_type: 'refrigerated',
      produced_in_cdp: false,
      purchasable: false,
      packaging_unit_type: 'kg',
      standard_package_quantity: '1',
      allow_remainder_package: true,
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-slate-600">A carregar produtos...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-800">Produtos</h1>
          <p className="text-slate-600 mt-2">Gerir catálogo de produtos</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition"
        >
          <Plus className="w-5 h-5" />
          <span>Novo Produto</span>
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Código</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Nome</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Unidade</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Validade</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Armazenamento</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">CDP</th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-slate-700">Estado</th>
                <th className="text-right px-6 py-4 text-sm font-semibold text-slate-700">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-500">
                    <Package className="w-12 h-12 mx-auto mb-4 text-slate-300" />
                    <p>Ainda não há produtos</p>
                  </td>
                </tr>
              ) : (
                products.map((product) => (
                  <tr key={product.id} className="hover:bg-slate-50 transition">
                    <td className="px-6 py-4">
                      <span className="font-mono text-sm font-medium text-slate-800">
                        {product.code}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-800">
                      {product.name}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      {product.unit}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      {product.shelf_life_days ? `${product.shelf_life_days} dias` : 'N/D'}
                    </td>
                    <td className="px-6 py-4">
                      {product.storage_type && (
                        <span className="inline-flex px-2 py-1 rounded text-xs font-medium bg-slate-100 text-slate-700 capitalize">
                          {product.storage_type}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      {product.produced_in_cdp && (
                        <span className="inline-flex px-2 py-1 rounded text-xs font-medium bg-blue-50 text-blue-700">
                          Sim
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex px-3 py-1 rounded-full text-xs font-medium ${
                        product.active
                          ? 'bg-green-50 text-green-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}>
                        {product.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          onClick={() => handleEdit(product)}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          title="Editar"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(product.id, product.name)}
                          className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition"
                          title="Eliminar"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Novo Produto */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h2 className="text-xl font-semibold text-slate-800">
                {editingProduct ? 'Editar Produto' : 'Novo Produto'}
              </h2>
              <button
                onClick={resetForm}
                className="p-2 hover:bg-slate-100 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Código *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Ex: PROD001"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Nome *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Nome do produto"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Unidade *
                  </label>
                  <select
                    required
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="kg">Quilograma (kg)</option>
                    <option value="g">Grama (g)</option>
                    <option value="L">Litro (L)</option>
                    <option value="ml">Mililitro (ml)</option>
                    <option value="units">Unidades</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Validade (dias)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.shelf_life_days}
                    onChange={(e) => setFormData({ ...formData, shelf_life_days: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Ex: 30"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Tipo de Armazenamento *
                  </label>
                  <select
                    required
                    value={formData.storage_type}
                    onChange={(e) => setFormData({ ...formData, storage_type: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="refrigerated">Refrigerado</option>
                    <option value="frozen">Congelado</option>
                    <option value="ambient">Ambiente</option>
                  </select>
                </div>
              </div>

              {formData.produced_in_cdp && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Configuração de Embalagem
                    </label>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Tipo de Unidade de Embalagem *
                    </label>
                    <select
                      required
                      value={formData.packaging_unit_type}
                      onChange={(e) => setFormData({ ...formData, packaging_unit_type: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="kg">Quilograma (kg)</option>
                      <option value="L">Litro (L)</option>
                      <option value="units">Unidades</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Quantidade Padrão por Embalagem *
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      required
                      value={formData.standard_package_quantity}
                      onChange={(e) => setFormData({ ...formData, standard_package_quantity: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="Ex: 1"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="flex items-center space-x-3">
                      <input
                        type="checkbox"
                        checked={formData.allow_remainder_package}
                        onChange={(e) => setFormData({ ...formData, allow_remainder_package: e.target.checked })}
                        className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500"
                      />
                      <span className="text-sm text-slate-700">Permitir embalagem divergente (resto)</span>
                    </label>
                  </div>
                </div>
              )}

              <div className="space-y-3 pt-4 border-t border-slate-200">
                <label className="flex items-center space-x-3">
                  <input
                    type="checkbox"
                    checked={formData.produced_in_cdp}
                    onChange={(e) => setFormData({ ...formData, produced_in_cdp: e.target.checked })}
                    className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500"
                  />
                  <span className="text-sm text-slate-700">Produzido no CDP</span>
                </label>

                <label className="flex items-center space-x-3">
                  <input
                    type="checkbox"
                    checked={formData.purchasable}
                    onChange={(e) => setFormData({ ...formData, purchasable: e.target.checked })}
                    className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500"
                  />
                  <span className="text-sm text-slate-700">Pode ser comprado</span>
                </label>
              </div>

              <div className="flex justify-end space-x-3 pt-6 border-t border-slate-200">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 text-slate-700 hover:bg-slate-100 rounded-lg transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? 'A guardar...' : (editingProduct ? 'Atualizar Produto' : 'Criar Produto')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
