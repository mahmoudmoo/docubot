# Launch kit (draft, not posted)

Everything here is a draft for the owner to review and publish by hand. Nothing in it has been posted.

## LinkedIn post (English, with an Arabic line)

I just shipped DocuBot: an AI support chatbot that answers customers only from a business's own documents,
in Arabic and English.

A clinic uploads its price list and FAQ, pastes one script tag on its site, and visitors get answers with
the source named. If the documents do not contain the answer, the bot says so and asks for an email instead
of guessing. That lead lands in the owner's dashboard.

You can try it without signing up (a fictional dental clinic):
https://docubot-web.vercel.app/en/demo
Code: https://github.com/mahmoudmoo/docubot

What I enjoyed building:

- RAG with a similarity threshold: below it, the model is not called at all, so it cannot hallucinate
- Small, topic-focused chunks that never mix Arabic and English (mixed chunks matched real questions badly)
- Prompt-injection defenses, with a test double that obeys injected text so a regression fails CI
- A Shadow DOM widget of about 7 KB that survives any host page's CSS, and mirrors for RTL
- Postgres for everything: pgvector for search, pg-boss for the queue, deployed on Vercel + Neon

Stack: NestJS, Next.js, PostgreSQL + pgvector, Gemini, TypeScript, Playwright, GitHub Actions.

بوت دعم عملاء بيرد من ملفات شركتك بس، بالعربي والإنجليزي، ويقولك لما ميعرفش بدل ما يألّف.

#RAG #NestJS #NextJS #pgvector #Gemini #Arabic #TypeScript

## Media to attach (3)

1. `docs/screenshots/doc-24/demo-en-widget-open.jpg` - the widget answering with a source
2. `docs/screenshots/doc-24/demo-ar-fallback.jpg` - Arabic fallback and lead form
3. `docs/design/11-playground-answers.png` - the playground retrieval panel (design prototype; replace with a real capture if you prefer)

A 20-30 second screen recording of the widget answering one Arabic and one English question would be the
best attachment. It has to be recorded by the owner against the live demo (it needs real chat requests).

## Owner checklist (needs your accounts, not automatable here)

- [ ] Review and edit the post, then publish it; paste the post link into the PR or the Linear issue.
- [ ] Record the GIF/video and add it to the README under the screenshots (and to the post).
- [ ] GitHub repo settings: description "AI customer-support chatbot (RAG) that answers from your documents in Arabic and English", website `https://docubot-web.vercel.app`, topics `rag`, `nestjs`, `nextjs`, `pgvector`, `gemini`, `chatbot`, `arabic`, `typescript`.
- [ ] Pin the repository on your GitHub profile; add it to the profile README's "Featured projects".
- [ ] LinkedIn: add DocuBot under Projects and Featured, with the live demo link.
- [ ] Add your LinkedIn URL to the Author section of the README.
- [ ] Repository Security tab: enable "Private vulnerability reporting" (SECURITY.md points to it).
- [ ] Run the "ZAP baseline" workflow once from the Actions tab and triage medium+ alerts.
