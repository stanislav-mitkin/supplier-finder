# supplier-profile Specification

## Purpose

Определяет, какие данные о поставщике собирает сервис и по каким правилам: каждое значение подтверждено цитатой со страницы-источника, непроверяемые данные не показываются как факты.

## Requirements

### Requirement: Supplier profile fields
The system SHALL represent each supplier as a profile with these fields: company name, website domain, source type (`supplier_site` or `aggregator`), supplier type (manufacturer, distributor, unknown), product categories, supplier location (city/region of the company), delivery or operating regions, phones, emails, messengers, minimum order quantity, approximate price, certificates and documents (e.g. ГОСТ, ТУ, ISO, HACCP, Halal, декларации), delivery terms, INN. Every field except name and domain MAY be empty. Supplier location and delivery regions MUST be stored and displayed as separate fields.

#### Scenario: Location differs from delivery region
- **WHEN** на сайте указано «Производство в Подольске, доставка по Москве и МО»
- **THEN** в профиле местоположение — «Подольск», а регионы доставки — «Москва», «Московская область»

#### Scenario: Missing price is shown as unknown
- **WHEN** на страницах поставщика нет цены
- **THEN** поле цены пустое, и карточка показывает «не указано», а не оценку

### Requirement: Evidence-backed values
Every non-empty extracted field value SHALL carry an evidence quote copied verbatim from the fetched page text and the URL of that page. The system MUST verify that the quote occurs in the fetched text (ignoring differences in whitespace and letter case); a value whose evidence fails verification MUST be discarded and the field left empty.

#### Scenario: Verified value is kept
- **WHEN** модель возвращает MOQ «от 50 кг» с цитатой «Минимальный заказ — от 50 кг», и эта фраза есть на странице
- **THEN** профиль содержит MOQ «от 50 кг» с цитатой и ссылкой на страницу

#### Scenario: Fabricated value is discarded
- **WHEN** модель возвращает сертификат «HACCP» с цитатой, которой нет в тексте страницы
- **THEN** сертификат не попадает в профиль, а в трейсе отмечено отклонённое значение

#### Scenario: Evidence is viewable
- **WHEN** пользователь наводит курсор или нажимает на значение поля в карточке
- **THEN** он видит цитату-доказательство и ссылку на страницу-источник

### Requirement: Contact validation
The system SHALL validate phones as Russian or international numbers (normalized to E.164), emails by address syntax, and INN as 10 or 12 digits with a valid checksum. Values failing validation MUST be discarded.

#### Scenario: Invalid INN is dropped
- **WHEN** извлечён ИНН «1234567890» с неверной контрольной суммой
- **THEN** поле ИНН остаётся пустым

#### Scenario: Phone is normalized
- **WHEN** на странице указан телефон «8 (843) 123-45-67»
- **THEN** профиль содержит телефон «+78431234567»

### Requirement: Extraction scope per supplier
For each candidate the system SHALL extract the profile from at most 2 pages of the same domain: the search result page (or the site home page when the result page is unavailable) and, when discoverable from it, one more page, preferring a contacts page over an about page. Pages that cannot be fetched or yield no readable text MUST be skipped without failing the supplier. A profile with no verified contacts and no other verified facts besides the name is an empty result: it MUST NOT be shown as a supplier card and SHALL instead be listed among unprocessable sources with a link to the source.

#### Scenario: Contacts page enriches the profile
- **WHEN** на главной странице нет телефона, а на найденной странице «Контакты» он есть
- **THEN** профиль содержит телефон с `source_url` страницы контактов

#### Scenario: Contacts page is preferred
- **WHEN** на главной странице есть ссылки и на «О компании», и на «Контакты»
- **THEN** второй загруженной страницей становится «Контакты»

#### Scenario: Unreadable site yields minimal card
- **WHEN** ни одна страница кандидата не дала читаемого текста
- **THEN** вместо карточки поставщика показывается минимальная запись — домен и ссылка на источник — в свёрнутом списке «Не удалось извлечь данные» с пометкой «сайт не открылся»

#### Scenario: Name-only result is listed, not shown as a card
- **WHEN** текст страниц прочитан, но не удалось подтвердить ни одного факта, кроме названия
- **THEN** карточка не показывается, а домен со ссылкой на источник появляется в списке «Не удалось извлечь данные» с пометкой «нет проверяемых данных»

### Requirement: Profile cache
The system SHALL cache extracted profiles by domain and reuse a cached profile younger than 7 days instead of fetching and extracting again. Cached cards MUST show when the data was collected.

#### Scenario: Cache hit
- **WHEN** домен уже извлекался 2 дня назад и снова попал в кандидаты
- **THEN** карточка строится из кэша без загрузки страниц и показывает дату сбора данных

#### Scenario: Stale cache is refreshed
- **WHEN** профиль домена в кэше старше 7 дней
- **THEN** система заново загружает страницы и обновляет кэш

### Requirement: Supplier card display
Each supplier card SHALL show the company name, a link to the website or source page, the source type label, supplier location, delivery regions, available contacts, and the additional fields (MOQ, price, certificates, delivery terms) when present. Empty fields MUST be explicitly shown as not specified so the user sees what is unknown.

#### Scenario: Card shows contacts and source
- **WHEN** профиль содержит сайт, телефон и email
- **THEN** карточка показывает кликабельную ссылку на сайт, телефон (tel:) и email (mailto:)
