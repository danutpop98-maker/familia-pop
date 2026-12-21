# Familia Pop pe iPhone, cu sincronizare

Durează în jur de 20 de minute și se face o singură dată. La final:

- aplicația se deschide de pe ecranul principal al iPhone-ului, ca o aplicație obișnuită;
- datele se sincronizează între laptop și telefoanele voastre;
- sarcinile marcate **👥 Comun** apar la amândoi.

Aveți nevoie de două conturi gratuite:

- **Supabase**: aici stau datele;
- **GitHub**: de aici se încarcă aplicația.

---

## 1. Supabase (datele)

1. Intră pe **supabase.com** → **Start your project** și creează-ți contul.
2. Apasă **New project**:
   - Name: `familia-pop`
   - Database password: alege una și păstreaz-o pentru tine. **Nu o trimite nimănui, nici mie.**
   - Region: **Central EU (Frankfurt)**
   - Plan: Free
3. Așteaptă 1–2 minute până e gata proiectul.
4. În meniul din stânga: **SQL Editor** → **New query**. Deschide fișierul `supabase/schema.sql`, copiază **tot** conținutul, lipește-l și apasă **Run**. Trebuie să apară „Success. No rows returned”.
5. **Project Settings → API Keys** (sau **Data API**). Copiază:
   - **Project URL** (arată ca `https://abcdefgh.supabase.co`);
   - cheia **publică**: `anon` sau `publishable`, care începe cu `eyJ…` sau `sb_publishable_…`.

   ⚠️ **Nu copia** cheia `service_role` / `secret`. Aceea e secretă și aplicația o refuză oricum.
6. **Trimite-mi în chat** Project URL și cheia publică. Le pun în aplicație, ca nimeni din familie să nu trebuiască să le scrie de mână. Cheia publică e făcută să stea în aplicație: regulile din `schema.sql` lasă pe fiecare să vadă doar datele familiei lui.

## 2. GitHub Pages (adresa aplicației)

1. Intră pe **github.com** și creează-ți contul, dacă nu ai unul.
2. Apasă **+** (dreapta sus) → **New repository**:
   - Name: `familia-pop`
   - **Public**, pentru că GitHub Pages e gratuit doar pentru proiectele publice. Public este **doar codul aplicației**: datele familiei stau în Supabase, protejate de parole.
   - Apasă **Create repository**.
3. Apasă linkul **uploading an existing file** și trage în pagină **cele 7 fișiere din folderul `web`**:
   - `index.html`
   - `config.js`
   - `sw.js`
   - `manifest.webmanifest`
   - `icon-180.png`
   - `icon-192.png`
   - `icon-512.png`

   Apoi apasă **Commit changes**.
4. Mergi la **Settings → Pages**:
   - Source: **Deploy from a branch**
   - Branch: **main**, folder **/ (root)**
   - Apasă **Save**.

   După 1–2 minute, pe aceeași pagină apare adresa: `https://NUMELE-TĂU.github.io/familia-pop/`.
5. Înapoi în Supabase: **Authentication → URL Configuration**:
   - **Site URL**: adresa de mai sus;
   - **Redirect URLs**: adaugă aceeași adresă.

   Așa, linkul de confirmare din email te aduce înapoi în aplicație.

## 3. Prima pornire

**Pe laptop (Dănuț)**

1. Deschide **adresa GitHub** în Safari, nu fișierul `familia-pop.html`.
2. Dacă ai deja date în fișierul local:
   - în fișierul vechi: **Setări → Exportă tot (JSON)**;
   - în adresa nouă: **Setări → Importă JSON**.

   Cele două variante au stocări separate în browser, deci datele nu se mută singure.
3. **Setări → Sincronizare → Conectează contul…** → scrie emailul și o parolă → **Creează cont nou**.
4. Deschide emailul de confirmare, apasă linkul și te întorci în aplicație.
5. Apasă **Creează familia**. Primești un **cod de invitație**, de exemplu `7F3A91C2`.

**Pentru Alexandra, pe laptop**

1. Comută pe profilul ei (cardul cu numele, jos în stânga).
2. **Setări → Sincronizare → Conectează contul…** → contul ei → **Intră în familie** cu codul primit.

**Pe iPhone (fiecare pe telefonul lui)**

1. Deschide adresa GitHub în **Safari**.
2. Apasă butonul **Partajează** → **Adaugă pe ecranul principal** → **Adaugă**.
3. Deschide aplicația de pe iconița **FP**.
4. Alege-ți profilul (Alexandra: avatarul din dreapta sus → Alexandra).
5. **Setări → Sincronizare → Conectează contul…** → **Intră** cu același email și aceeași parolă.

## Cum se folosește

- Bifa **👥 Comun** pe o sarcină o face vizibilă la amândoi. Dacă unul o bifează ca făcută, apare făcută la amândoi.
- Ce nu e comun rămâne personal: obiectivele, obiceiurile, prioritățile și revizuirile fiecăruia.
- În **Săptămâna** vezi și tura celuilalt.
- Fără internet aplicația merge normal. Modificările pleacă la server când revine conexiunea; starea se vede în **☁**.
- Dacă aceleași date personale au fost schimbate pe două dispozitive fără internet, aplicația **te întreabă** ce păstrezi. Nu suprascrie nimic singură.
- Backupul rămâne la **Setări → Exportă tot (JSON)**. Exportul nu conține parole.

## Limite de știut

- Planul gratuit Supabase **pune proiectul pe pauză după ~7 zile fără activitate**. Îl repornești din panoul Supabase. Dacă folosiți aplicația zilnic, nu se întâmplă.
- Pe iPhone, Apple poate șterge datele site-urilor nefolosite multe săptămâni. Cu sincronizarea, datele se recuperează de pe server la următoarea conectare.
- Profilul celuilalt se deschide pe un dispozitiv doar cu parola lui.
