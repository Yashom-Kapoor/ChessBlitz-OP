import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { getShopData, getShopPrices } from '@/api/HandleShop';
import { activatePuzzleItem, getPuzzleInventory, ItemSelection, PuzzleInventory } from '@/api/BoardReward';
import { useUser } from './UserContext';

interface ShopContextType {
  currency: number;
  themePrices: Record<string, number>;
  boardStatus: Record<string, boolean>;
  inventory: PuzzleInventory | null;
  loadInventory: () => Promise<void>;
  activateItem: (selection: ItemSelection, version: number) => Promise<void>;
  loadShop: () => Promise<void>;
  loadPrices: () => Promise<void>;
}

const ShopContext = createContext<ShopContextType | undefined>(undefined);

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const { authUserId } = useUser();
  const currentUserId = useRef(authUserId);
  currentUserId.current = authUserId;
  const [currency, setCurrency] = useState(0);
  const [themePrices, setThemePrices] = useState<Record<string, number>>({});
  const [boardStatus, setBoardStatus] = useState<Record<string, boolean>>({});

  const [inventory, setInventory] = useState<PuzzleInventory | null>(null);
  const applyInventory = useCallback((data: PuzzleInventory) => {
    if (authUserId === currentUserId.current) {
      setInventory(previous => !previous || data.version >= previous.version ? data : previous);
    }
  }, [authUserId]);
  const loadInventory = useCallback(async () => {
    if (authUserId) applyInventory(await getPuzzleInventory(authUserId));
  }, [authUserId, applyInventory]);
  const activateItem = useCallback(async (selection: ItemSelection, version: number) => {
    if (!authUserId) throw new Error('Please sign in to use items.');
    try {
      applyInventory(await activatePuzzleItem(selection, version, authUserId));
    } catch (error) {
      await loadInventory().catch(() => {});
      throw error;
    }
  }, [authUserId, applyInventory, loadInventory]);

  useEffect(() => {
    setInventory(null);
    setCurrency(0);
    setBoardStatus({});
  }, [authUserId]);

  const loadShop = useCallback(async () => {
    if (!authUserId) return;
    try {
      const data = await getShopData();
      if (currentUserId.current !== authUserId) return;
      setCurrency(data.currency);
      setBoardStatus(data);
      await loadInventory();
    } catch (error) {
      console.log('Error loading shop:', error);
    }
  }, [authUserId, loadInventory]);

  const loadPrices = useCallback(async () => {
    try {
      const data = await getShopPrices();
      setThemePrices(data);
    } catch (error) {
      console.log('Error loading prices:', error);
    }
  }, []);

  return (
    <ShopContext.Provider value={{ currency, themePrices, boardStatus, inventory, loadInventory, activateItem, loadShop, loadPrices }}>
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
