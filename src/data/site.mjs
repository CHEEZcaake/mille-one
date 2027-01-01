import { PHOTOS } from './photos.mjs'

// Mağazanın gerçek bilgileri. Boş alanlar sitede görünmez; `node build.mjs --live` hepsi dolmadan çalışmaz.
export const COMPANY = {
  legalName: '', // ticaret unvanı
  address: '',
  kvk: '',
  btw: '',
  email: '',
  phone: '',
};

// Teslim noktaları. Adları i18n.mjs içinde pt_{id}. Adres sözleşmeli noktalarla birlikte doldurulur.
export const PICKUP_POINTS = [
  { id: 'centrum', address: '' },
  { id: 'station', address: '' },
  { id: 'noord', address: '' },
];

// Backend bağlandığında true yapılır: ödeme ve sipariş artık sunucuda işleniyor demektir.
export const BACKEND_READY = false;

// Yayından önce tedarikçi fotoğrafıyla değişecek görseller. Nedenleri docs/GORSEL_REHBERI.md içinde.
export const PHOTOS_TO_REPLACE = [
  'moccamaster', // fotoğraf K741.64B, satılan model KBG 741 AO
];

export const missingForLaunch = (products = []) => [
  ...Object.entries(COMPANY).filter(([, v]) => !v).map(([k]) => `COMPANY.${k}`),
  ...PICKUP_POINTS.filter(p => !p.address).map(p => `PICKUP_POINTS.${p.id}.address`),
  ...(BACKEND_READY ? [] : ['BACKEND_READY']),
  ...products.filter(p => p.priceIsSample).map(p => `gerçek fiyat: ${p.id}`),
  // Stok kaynağı bağlanmadan ve ikinci el parçanın durumu yazılmadan satış açılmaz
  ...products.filter(p => p.sizes ? !p.sizes.length : p.stockStatus === 'unknown').map(p => `${p.sizes ? 'numaralar' : 'stok'}: ${p.id}`),
  ...products.filter(p => p.sizes?.some(s => s.stockStatus === 'unknown')).map(p => `stok: ${p.id}`),
  ...products.filter(p => (p.condition ?? 'new') !== 'new' && !p.conditionNote).map(p => `ürün durumu notu: ${p.id}`),
  ...products.filter(p => (p.condition ?? 'new') !== 'new' && p.ownPhoto !== true).map(p => `satılan parçanın fotoğrafı: ${p.id}`),
  ...PHOTOS_TO_REPLACE.map(id => `fotoğraf: ${id}`),
  ...Object.entries(PHOTOS)
    .filter(([, shots]) => shots.some(shot => shot.permissionPending))
    .map(([id]) => `fotoğraf izni: ${id}`),
];
