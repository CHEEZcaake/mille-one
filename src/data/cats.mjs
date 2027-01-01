// Kategoriler: img, kart görseli olarak kullanılacak ürünün id'si
const L = (nl, en) => ({ nl, en });
export const CATS = [
  { id: 'supermarkt', img: 'nutella', name: L('Supermarkt', 'Groceries') },
  { id: 'wereldkeuken', img: 'kikkoman', name: L('Wereldkeuken', 'World food') },
  { id: 'audio', img: 'airpods-max', name: L('Audio', 'Audio') },
  { id: 'elektronica', img: 'iphone-15-pro', name: L('Telefoons & computers', 'Phones & computers') },
  { id: 'gaming', img: 'dualsense', name: L('Gaming', 'Gaming') },
  { id: 'keuken', img: 'moccamaster', name: L('Keuken & huishouden', 'Kitchen & household') },
  { id: 'speelgoed', img: 'rubiks-cube', name: L('Speelgoed', 'Toys') },
  { id: 'mode', img: 'rayban-clubmaster', name: L('Mode & beauty', 'Fashion & beauty') },
];
