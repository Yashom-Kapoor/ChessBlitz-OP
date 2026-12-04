import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { getShopData, getShopPrices } from '@/api/HandleShop';
import { useUser } from './UserContext';

interface ShopContextType {
  currency: number;
  themePrices: Record<string, number>;
  boardStatus: Record<string, boolean>;
  loadShop: () => Promise<void>;
  loadPrices: () => Promise<void>;
}

const ShopContext = createContext<ShopContextType | undefined>(undefined);

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const { authUserId, isGuest } = useUser();
  const currentUserId = useRef(authUserId);
  currentUserId.current = authUserId;
  const [currency, setCurrency] = useState(0);
  const [themePrices, setThemePrices] = useState<Record<string, number>>({});
  const [boardStatus, setBoardStatus] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setCurrency(0);
    setBoardStatus({});
  }, [authUserId]);

  const loadShop = useCallback(async () => {
    // A guest has no blitz or shop: nothing to load, and the server would refuse anyway.
    if (!authUserId || isGuest) return;
    try {
      const data = await getShopData();
      if (currentUserId.current !== authUserId) return;
      setCurrency(data.currency);
      setBoardStatus(data);
    } catch (error) {
      console.log('Error loading shop:', error);
    }
  }, [authUserId, isGuest]);

  // Prices are the same for every player and rarely change, so fetch them once, not on every
  // tab visit. A failed fetch is retried on the next call.
  const pricesRequest = useRef<Promise<void> | null>(null);
  const loadPrices = useCallback(() => {
    pricesRequest.current ??= getShopPrices().then(setThemePrices, error => {
      pricesRequest.current = null;
      console.log('Error loading prices:', error);
    });
    return pricesRequest.current;
  }, []);

  return (
    <ShopContext.Provider value={{ currency, themePrices, boardStatus, loadShop, loadPrices }}>
      {children}
    </ShopContext.Provider>
  );
}

export function useShop() {
  const context = useContext(ShopContext);
  if (context === undefined) {
    throw new Error('useShop must be used within a ShopProvider');
  }
  return context;
}
