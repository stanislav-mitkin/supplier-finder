# Ручная разметка извлечённых фактов

Случайная выборка 20 из 593 фактов (seed 42), не больше 4 фактов одного поля.

**Как размечать.** В колонке «Оценка» поставьте `+`, если значение верно извлечено из цитаты и относится именно к этому полю
(например, «от 50 кг» — это действительно минимальный заказ, а не фасовка; город — местоположение компании, а не доставка).
Поставьте `−`, если значение искажено, относится к другому полю или к другой компании. Пустая клетка — не размечено.
Что цитата есть на странице, уже проверено кодом; открывать источник нужно только при сомнениях.

После разметки: `npm run label -- score`, затем `npm run eval -- --offline`.

| # | Поле | Значение | Цитата | Источник | Оценка |
|---|---|---|---|---|---|
| 1 | Ассортимент | быстрого приготовления | Быстрого приготовления | [russhoreca23.ru](https://russhoreca23.ru/specii-pripravy) |  |
| 2 | Ассортимент | мешки для мусора | мешки для мусора; | [mystery.ru](https://nn.mystery.ru/) |  |
| 3 | Ассортимент | пакеты | Пакеты | [artplast.ru](https://nizhniy-novgorod.artplast.ru/) |  |
| 4 | Ассортимент | одноразовая пластиковая посуда | одноразовой пластиковой посуды и материалов для упаковки продуктов питания | [atlas-nn.ru](https://www.atlas-nn.ru/) |  |
| 5 | Email | izhpackmarket@gmail.com | Почта izhpackmarket@gmail.com | [xn--80aapbjoboyoy.xn--p1ai](https://xn--80aapbjoboyoy.xn--p1ai/city/eko-upakovka-ekaterinburg) |  |
| 6 | Мессенджер | WhatsApp | Написать в WhatsApp | [kraft-upakovka.ru](https://kraft-upakovka.ru/kontakty/) |  |
| 7 | Регион доставки | Казань | Доставка по Казани каждый день | [regtorg.ru](https://kazan.regtorg.ru/goods/t1254300-syr_dlya_piccy_ot_proizvoditelya_mocarella_horeca.htm) |  |
| 8 | Регион доставки | Россия | Обширная сеть филиалов + доставка по всей России | [trial-market.ru](https://ekaterinburg.trial-market.ru/pishchevaya-upakovka/bumazhnye-kontejnery/kraft-kontejnery) |  |
| 9 | Телефон | +79222253872 | +7 (922) 225-38-72 +79222253872 | [kraft-upakovka.ru](https://kraft-upakovka.ru/kontakty/) |  |
| 10 | Email | office@gurman-llc.ru | office@gurman-llc.ru | [gurman-llc.ru](https://gurman-llc.ru/contacts/) |  |
| 11 | Мин. заказ | минимальный заказ — 1 000 ₽ | Для розницы минимальный заказ — 1 000 ₽. | [sulabash.ru](https://sulabash.ru/) |  |
| 12 | Регион доставки | Ростовская область | Москва, Ставрополь, Кабардино-Балкария, Краснодарский и Ставропольский края, Ростовская область - вот далеко не полный перечень регионов России | [sun-isle.ru](https://sun-isle.ru/) |  |
| 13 | Телефон | +78312180006 | Телефон: 8 (831) 218-00-06 | [mystery.ru](https://nn.mystery.ru/contacts/) |  |
| 14 | Документы | Сертификаты | Наша эко упаковка имеет все необходимые сертификаты и соответствия требованиям ГОСТ. | [xn--80aapbjoboyoy.xn--p1ai](https://xn--80aapbjoboyoy.xn--p1ai/city/eko-upakovka-ekaterinburg) |  |
| 15 | Тип поставщика | distributor | Найдено 193 товара | [groster.me](https://yekaterinburg.groster.me/catalog/eco-upakovka) |  |
| 16 | Местоположение | Свердловская область, Екатеринбург | Офис компании: Свердловская область, г. Екатеринбург, Сибирский тракт, 8Б, офис 512 | [kraft-upakovka.ru](https://kraft-upakovka.ru/kontakty/) |  |
| 17 | Документы | полный пакет сопроводительных документов и сертификатов | Полный пакет сопроводительных документов и сертификатов. | [moldolina.site](https://moldolina.site/syiryi) |  |
| 18 | Мин. заказ | от 1 мешка | Минимальная партия - от 1 мешка | [ugagro.com](https://ugagro.com/) |  |
| 19 | Условия доставки | доставка любым видом транспорта в любую точку России и стран СНГ | Для клиентов компании организована доставка любым видом транспорта в любую точку России и стран СНГ. | [atlas-nn.ru](https://www.atlas-nn.ru/) |  |
| 20 | Документы | FSSC 22000 | производятся согласно стандартам FSSC 22000, ISO и HACCP | [osqgroup.ru](https://osqgroup.ru/catalog/kraft-konteynery/) |  |
