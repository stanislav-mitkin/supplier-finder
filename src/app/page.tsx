import { SearchApp } from "@/components/search/search-app";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Поиск поставщиков продуктов питания</h1>
        <p className="max-w-2xl text-muted-foreground">
          Укажите товар и регион. Сервис найдёт поставщиков в интернете, откроет их сайты и соберёт контакты,
          минимальный заказ, цены, документы и условия доставки. У каждого значения есть цитата с сайта, ничего не
          додумывается.
        </p>
      </header>
      <SearchApp />
    </main>
  );
}
