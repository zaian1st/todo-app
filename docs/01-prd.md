# 01 - PRD: Small To-Do App

| Field | Value |
|---|---|
| Owner | Ahmed Tarek (Director, Product + Tech Lead) |
| Approver | zaian |
| Status | Draft, waiting for Architect design and zaian approval |
| Date | 2026-12-02 |
| App location | `./` |

## 1. Problem
People need a fast, zero-friction place to write down what they have to do and tick it off. Most to-do tools add accounts, projects, tags and sync before you can type one task. We want the opposite: open it, type, done, and the list is still there tomorrow.

## 2. Target users
- **Primary:** one person on one device (zaian first) who wants a quick personal task list in the browser.
- **Not targeted in MVP:** teams, shared lists, multi-device users, mobile-app users.

## 3. Goals and non-goals
**Goals**
- Add, edit, complete and delete a task in under 3 seconds each.
- Tasks survive page reload and browser restart.
- Works offline with no sign-up and no server.

**Non-goals (MVP)**
- User accounts, login, cloud sync, sharing.
- Due dates, reminders, notifications, priorities, tags, sub-tasks.
- AI features, native mobile apps, analytics.

## 4. User stories with acceptance criteria

**US-1 Add a task**
As a user, I want to type a task and add it, so I can capture it quickly.
- Given the input box, when I type text and press Enter (or click Add), then the task appears at the bottom of the list, unchecked.
- Empty or whitespace-only input is not added; leading/trailing spaces are trimmed.
- Max 200 characters; the input stops accepting text past the limit.
- The input clears and keeps focus after adding.

**US-2 Complete / un-complete a task**
As a user, I want to tick a task off, so I can see what is done.
- Clicking the checkbox toggles the task between active and completed.
- Completed tasks show struck-through, muted text.
- The "N items left" counter updates immediately.

**US-3 Edit a task**
As a user, I want to fix a task's text, so typos do not stay.
- Double-click the text (or click an Edit button) to enter edit mode with the current text selected.
- Enter or blur saves; Escape cancels and restores the old text.
- Saving empty text deletes the task (same rule as US-4, no confirm).

**US-4 Delete a task**
As a user, I want to remove a task I no longer need.
- Each task has a Delete button; clicking it removes the task immediately.
- No confirmation dialog (keeps it fast; the scope is small).

**US-5 Persistence**
As a user, I want my list to still be there when I come back.
- Every add/edit/toggle/delete is saved locally at once.
- After reload or browser restart, the same tasks appear in the same order with the same states.
- If stored data is missing or corrupt, the app starts with an empty list and does not crash.

**US-6 Filter and clear (Should)**
As a user, I want to see only active or completed tasks and clear finished ones.
- Filters: All / Active / Completed; the selected filter is highlighted.
- "Clear completed" removes all completed tasks; it is hidden when there are none.

**US-7 Basic accessibility (Must, cross-cutting)**
- Every action works by keyboard alone (Tab, Enter, Space, Escape).
- Controls have accessible labels; colour contrast meets WCAG AA.
- Layout is usable from 360 px wide (phone browser) to desktop.

## 5. RICE-ranked feature list
Scale: Reach = share of users per session (0-10), Impact 0.25 / 0.5 / 1 / 2 / 3, Confidence 0-100%, Effort in person-days. Score = R x I x C / E.

| Rank | Feature | Reach | Impact | Conf. | Effort | RICE | MoSCoW | Release |
|---|---|---|---|---|---|---|---|---|
| 1 | Add task (US-1) | 10 | 3 | 100% | 0.5 | 60.0 | Must | MVP |
| 2 | Complete / un-complete (US-2) | 10 | 3 | 100% | 0.5 | 60.0 | Must | MVP |
| 3 | Delete task (US-4) | 8 | 2 | 100% | 0.25 | 64.0 | Must | MVP |
| 4 | Local persistence (US-5) | 10 | 3 | 90% | 0.5 | 54.0 | Must | MVP |
| 5 | Edit task (US-3) | 6 | 1 | 90% | 0.5 | 10.8 | Must | MVP |
| 6 | Keyboard + a11y basics (US-7) | 10 | 1 | 80% | 0.5 | 16.0 | Must | MVP |
| 7 | Filter + clear completed (US-6) | 5 | 1 | 80% | 0.5 | 8.0 | Should | MVP (cut first if late) |
| 8 | Drag-to-reorder | 3 | 0.5 | 60% | 1 | 0.9 | Could | v1 |
| 9 | Due dates | 4 | 1 | 50% | 1.5 | 1.3 | Could | v1 |
| 10 | Export / import JSON | 2 | 1 | 70% | 0.5 | 2.8 | Could | v1 |
| 11 | Dark mode | 4 | 0.5 | 70% | 0.5 | 2.8 | Could | v1 |
| 12 | Accounts + cloud sync | 3 | 2 | 40% | 8 | 0.3 | Won't (now) | v2 |
| 13 | Native mobile app / PWA install | 3 | 1 | 40% | 5 | 0.24 | Won't (now) | v2 |
| 14 | AI task suggestions | 2 | 0.5 | 20% | 5 | 0.04 | Won't (now) | Later, only if asked |

Note: Delete scores slightly above Add because it is cheaper, but all four core CRUD + persistence items ship together; RICE here confirms the cut line, not the build order.

## 6. MVP scope
**In**
1. Add a task (trimmed, non-empty, max 200 chars).
2. Mark complete / un-complete, with items-left counter.
3. Edit task text inline; Delete task.
4. Persist all tasks locally in the browser; survive reload; tolerate corrupt data.
5. Filter All/Active/Completed + Clear completed; keyboard-accessible, responsive single page.

**Out (later)**
- v1: reorder, due dates, export/import, dark mode.
- v2: accounts, sync across devices, mobile/PWA.
- Later only on request: AI features, sharing, reminders.

**Constraints**
- Single user, single device, no backend, no login, no third-party services, no cost.
- Runs in current Chrome, Edge, Firefox, Safari.
- Stack choice is the Architect's call, but the Director's guidance is: the smallest stack that meets this (a static front-end with browser storage). No server, database or auth in MVP. Any backend proposal needs an ADR justifying it.

## 7. Success metrics
- All 7 user stories pass QA acceptance tests.
- Each core action (add, toggle, edit, delete) completes in 3 seconds or less for a new user without instructions.
- 0 data-loss bugs across reload/restart in QA.
- Page loads in under 1 s on a normal laptop; no console errors.
- zaian uses it for one week and keeps using it (qualitative check).

## 8. Risks (initial)
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Browser storage cleared by user/browser, tasks lost | Medium | Medium | State it in the UI footer; export/import in v1. |
| Scope creep (dates, tags, sync) | High | Medium | This PRD's "Out" list; Director rejects additions until v1. |
| XSS via task text rendered as HTML | Low | High | Render as text only; Security review checks it. |
| Over-engineered stack | Medium | Medium | Architect must justify anything beyond static front-end. |

## 9. Sprint plan (one short sprint, about 3-4 working days)

| # | Task | Size | Owner agent | Depends on |
|---|---|---|---|---|
| T1 | System design + ADR (stack, storage, data model) | S | architect | PRD |
| T2 | zaian approves design | S | zaian | T1 |
| T3 | UI layout + components: input, list, item, filters, counter; a11y + responsive | M | ux-frontend | T2 |
| T4 | Task store: CRUD logic + local persistence + corrupt-data fallback | S | ux-frontend (no backend needed) | T2 |
| T5 | Wire UI to store; filters and clear completed | S | ux-frontend | T3, T4 |
| T6 | Unit tests (store) + acceptance tests for US-1..US-7 | M | qa-engineer | T5 |
| T7 | Security review (XSS, storage handling, dependencies) | S | security-engineer | T6 |
| T8 | Static build + hosting/run instructions | S | devops-mlops | T7 |
| T9 | Code review gate + Final System Design Doc | S | Director | T8 |

Not used in this project: backend-dev, native-app-dev, ai-ml-engineer (no backend, no mobile app, no AI in MVP).

**Definition of done**
- All MVP acceptance criteria pass; tests exist and are green.
- Security findings closed or accepted by zaian.
- Code review: APPROVE against the approved design.
- App runs locally from `./` with a one-line documented command.
- Final System Design Doc signed off by zaian.

## 10. Handoff
**To:** architect
**Ask:** Produce the system design and ADR(s) for the MVP above, keeping to the smallest viable stack. Return it for zaian's approval. Builders do not start before approval.
