/// <reference types="vite/client" />

/** Khai bao bien moi truong cua giao dien de go sai ten la bao loi luc kiem kieu. */
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** 'vercel' de thu nho anh qua /_vercel/image (ADR-241); dat trong buildCommand cua vercel.json. */
  readonly VITE_IMAGE_PROXY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
