# Badges (Achievements)

Course Badges live in the Achievements tab (`/ultra/courses/C/achievements`).
**All badge work goes through `bb.badge.*`.** Publishing cannot be undone:
publish only on the user's word.

## Runbook

1. Boot as in SKILL.md (server, helper, `bb.token()`).
2. `await bb.badge.list()` to see what exists; `await bb.badge.counts()`
   for recipients.
3. `await bb.badge.create(name, description, columnId, minGrade)` → 201, a
   **draft**. `description` is required, max 500 characters; `columnId` is
   the gradebook column the badge watches; `minGrade` the points needed
   (`0` would be the "completed" reading). `bb.badge.patch(id, {description})`
   edits a draft.
4. Show the user name, description and rule. On their yes:
   `await bb.badge.publish(id)`.
5. `await bb.badge.list()` again: **the list is the truth, not the
   status** (one `publish` answered 400 yet had published; the next
   answered 200). Reload the Achievements page to see it (the SPA caches
   the list). Record the id in `blackboard/STATE.md`.

```js
await bb.badge.list()     // {results:[...], lastEvaluatedKey}
await bb.badge.counts()   // {achievements:{<id>: recipients}}
await bb.badge.create('Check 2 done', 'You completed …', '_COLUMN_1', 4)   // 201, draft
await bb.badge.patch(id, {description: '…'})                               // 200 on a draft
await bb.badge.publish(id)   // PATCH {published:true}; irreversible (edits then give 400 "May not edit a published achievement")
await bb.badge.remove(id)    // DELETE; 204, works on a published badge too (its recipients lose it)
```

Recipients are evaluated against existing grades on publish: a badge had 7
the moment it was published and 10 a minute later. There is no
`POST …/{id}/publish` route.

**Do not write token code in `browser_evaluate`.** The token handling
lives in `bb.js`, where it is documented and where the Claude Code
permission classifier has been told to expect it (the course repo's
`.claude/settings.json`, `autoMode.allow`; `course-repo.md`). Inline code
that reads `sessionStorage` or mentions the token endpoint was what
tripped the classifier on 2026-09-12; the helper calls did not.

## How the service is reached (network log, 2026-09-12)

The microservice behind Achievements answers **401 to the session
cookie**; it wants a bearer token.

```
GET /learn/api/v1/foundationsToken/context        (session cookie + X-Blackboard-XSRF; JSON)
GET https://ada.blackboard.com/foundations/eu.prod/prod/lms-achievements/api/v1
      /tenants/{tenant}/courses/{foundationsId}/achievements
GET  ...achievements/memberships/count            both with `Authorization: Bearer <token>`
```

`foundationsToken/context` only maps the services (tenant, person,
capabilities); it carries **no token**. The token is an Anthology
"foundations" JWT that Ultra embeds in the page bootstrap and keeps as
base64 JSON in the tab's sessionStorage: `{accessToken, refreshToken,
expiresAt (s), refreshTokenExpiresAt}`, about an hour's life. A fresh one:
`POST /learn/api/v1/foundationsToken` with the XSRF header and body `{}`
(200, same shape; GET is 405, no header is 403 "not associated with a
valid session"). The service wants `Authorization: Bearer <accessToken>`
(403 "Invalid token format" for anything else). The path is same-origin,
so a plain `fetch` from the tab works. `bb.badge.token()` does all of
this inside the tab and hands the token to nothing but that fetch.

The course id in the path is the course's **`foundationsId`** (`GET I` →
`foundationsId`, a dashed v1 UUID; **not** the course `uuid`, which is a
different dashless id and gets 403 "May not view achievements").
`bb.badge.base()` reads it. The tenant id is ADA's (`ada-instance.md`),
a constant in `bb.js`.

A badge record:

```js
{ id, tenantId, courseId, createdAt, modifiedAt, name, description,
  image: './static/images/achievements/check.svg',   // stock image, by path
  published: false, ltiPlacement: null, ltiBadgeUrl: null,
  customBadge: null, customBadgeUnsplashPhotoId: null, customBadgeImageSource: null, customBadgeAlt: null,
  rules: [ { id, name: '9qd96',            // the interface uses a random 5-char name
             criteria: [ { type: 'Grade', columnId: '_COLUMN_1', minGrade: 4.0, maxGrade: null, gradingSchema: 'Points' } ] } ] }
```

Stock images resolve under
`https://dmuwut6e40u5o.cloudfront.net/ultra/static/images/achievements/`;
`bb.badge.IMG.check` is the Check mark, the image both courses use for all
knowledge-check badges so they read as a set. Another image:
`bb.badge.create(..., {image: './static/images/achievements/<name>.svg'})`
(only `check.svg` is a verified file name).

## The form, when it works

On 2026-09-12 the badge editor rendered empty on one course (SPA route and
full load alike, for a draft and for `/achievements/new`; the network log
had no request to the badge service at all, only a New Relic `jserrors`
post every 30 s), so on this instance the API is the route that works. A
fresh load of `/achievements` clears a stuck route. The same day an
already published badge did it too: opening it went to
`/achievements/edit/{uuid}?tab=badgeSettings` and showed only a close
"×"; Close did not leave the route, and "Add Course Badge" behind it did
nothing. As filled by hand on
another course on 2026-09-08:

- **Name** is the editable page title, not a labelled field.
- **Description**, required, max 500 characters.
- **Badge image**: 13 stock images plus an upload. Their alt text is the only
  way to tell them apart from a script - Mountain with flag at the peak
  (the default), Target with bullseye, **Check mark**, Five-pointed star,
  Rocket, Lightbulb, Chat bubbles, Puzzle piece, Magnifying glass with a
  question mark, Calendar with check mark, Hand holding heart, Person
  carrying a pennant, Three people holding hands, Globe. **The stock images
  resist scripting**: they sit in a `table[role=grid]` the bridge's
  snapshot does not expose; a scripted `click()`, a full synthetic pointer
  sequence, and focus + trusted Enter all left the default selected. Have
  a human click the image, or use the API. The target is the `<img>`
  itself: clicking it selects the image, clicking its `[role=gridcell]`
  does not (2026-09-08).
- **Earning requirement**: a gradable item plus a threshold. The dropdown
  lists only items whose column carries points (a hidden column with
  points was listed too), so make the column real first. Presets are
  "N points or higher" down to 1 - **there is no 0** - plus *Custom range*,
  which does accept a minimum of 0.
- **Publish** raises a "Confirm Publishing" dialog warning that **once
  published, badges cannot be edited**. Get the description right first; a
  click that seems to do nothing has left that dialog open.

The OIDC/LTI frames that fire on the Achievements tab are the
`OpenBadgeProvider` placement (Class Technologies), unrelated to course
badges.
