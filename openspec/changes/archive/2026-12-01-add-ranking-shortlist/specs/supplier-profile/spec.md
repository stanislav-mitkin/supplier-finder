## MODIFIED Requirements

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
