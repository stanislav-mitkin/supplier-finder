# action-feedback Specification

## Purpose

Гарантирует, что пользователь всегда видит результат своего действия: ни одна кнопка не завершается тихой ошибкой.

## Requirements

### Requirement: Error notification for every action
Every user action that performs an operation which can fail (search, shortlist add/remove, note save, contacted mark, RFQ draft generation, copying to clipboard) SHALL report a failure with a toast notification that states what failed in plain Russian. The application MUST NOT swallow errors of user-initiated operations silently.

#### Scenario: Search fails
- **WHEN** запрос поиска не удался из-за сети или сервера
- **THEN** появляется уведомление об ошибке, а результаты, полученные до сбоя, остаются на экране

#### Scenario: Clipboard is unavailable
- **WHEN** пользователь нажимает «Копировать», а браузер запрещает доступ к буферу обмена
- **THEN** появляется уведомление «Не удалось скопировать — выделите текст и скопируйте вручную»

#### Scenario: RFQ generation fails
- **WHEN** сервер не смог подготовить черновик КП или лимит исчерпан
- **THEN** появляется уведомление с причиной, а введённые параметры остаются в форме

### Requirement: Confirmation of non-obvious results
Actions whose result is not immediately visible on screen (adding to the shortlist from the results, removing from the shortlist, copying, saving a note) SHALL confirm success with a short toast notification.

#### Scenario: Added to shortlist
- **WHEN** пользователь добавляет поставщика в шортлист из результатов поиска
- **THEN** появляется уведомление «Добавлено в шортлист» с названием поставщика

#### Scenario: Copied
- **WHEN** черновик КП скопирован в буфер обмена
- **THEN** появляется уведомление «Черновик скопирован»
