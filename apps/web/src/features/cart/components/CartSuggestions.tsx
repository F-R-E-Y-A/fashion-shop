import { ProductCard } from '@/features/products';

import type { Cart } from '../api/cart.api.js';
import { useCartSuggestions } from '../api/useCartSuggestions.js';
import styles from './CartSuggestions.module.css';

export const CART_SUGGESTIONS_LIMIT = 4;

/**
 * Khoi "Goi y mua them" duoi danh sach mon (ban mau V2.1 `.csug`, GET /cart/suggestions): the san pham
 * co san nut them nhanh. Khoi phu: dang tai, loi hay may chu tra rong thi an, trang gio van dung.
 * Mon vua cho vao gio bi loai ngay ca khi goi y cu con dang hien trong luc tai lai.
 */
export function CartSuggestions({ cart }: { cart: Cart }) {
  const suggestions = useCartSuggestions(cart, CART_SUGGESTIONS_LIMIT);
  const inCart = new Set(cart.items.map((item) => item.productId));
  const products = (suggestions.data ?? []).filter((product) => !inCart.has(product.id));
  if (products.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="cart-suggest-title">
      <h2 id="cart-suggest-title" className={styles.title}>
        Gợi ý mua thêm
      </h2>
      <ul className={styles.grid}>
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </ul>
    </section>
  );
}
