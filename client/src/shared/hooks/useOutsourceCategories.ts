import { useState, useEffect } from 'react';
import { api } from '@/shared/api/client';

export function useOutsourceCategories() {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    const loadCategories = async () => {
      try {
        setLoading(true);
        const data = await api.categories.outsource.getAll();
        setCategories(data);
      } catch (err) {
        setError(err as Error);
        console.error('Failed to load outsource categories:', err);
      } finally {
        setLoading(false);
      }
    };

    loadCategories();
  }, []);

  const getCategoryById = (id: string) => {
    return categories.find(c => c.id === id);
  };

  return { categories, loading, error, getCategoryById };
}
