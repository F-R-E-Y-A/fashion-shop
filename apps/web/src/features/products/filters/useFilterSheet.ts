import { useCallback, useState } from 'react';

/**
 * Trang thai lop noi bo loc (ngan keo ben trai tren may tinh, tam truot tu day tren dien thoai).
 * Dong lop noi thi tra focus ve nut "Loc" da mo no.
 */
export function useFilterSheet() {
  const [sheetOpen, setSheetOpen] = useState(false);
  // Ref dang ham (state) de co the nhan focus khi dong tam ma khong doc ref luc render.
  const [toggle, setToggle] = useState<HTMLButtonElement | null>(null);

  const openSheet = useCallback(() => setSheetOpen(true), []);
  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    toggle?.focus();
  }, [toggle]);

  return { sheetOpen, openSheet, closeSheet, attachToggle: setToggle };
}
