import { lazy } from 'react';

export {
  addToCart,
  buyNowCartItem,
  type Cart,
  type CartItem,
  cartKeys,
  getCart,
  mergeCart,
} from './api/cart.api.js';
export { type AddToCartInput, useAddToCart } from './api/useAddToCart.js';
export { AddToCartButton } from './components/AddToCartButton.js';
export { BuyNowButton } from './components/BuyNowButton.js';
export { CartAddedToast } from './components/CartAddedToast.js';

export const CartPage = lazy(() =>
  import('./pages/CartPage.js').then((m) => ({ default: m.CartPage })),
);
