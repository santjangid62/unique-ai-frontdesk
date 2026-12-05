# Hostinger par website live karna (Vercel ke bina)

Yeh app **ek hi Node.js process** hai: Express API + built React site (`client/dist`) dono ek hi domain se
serve hote hain. Database **MongoDB Atlas** par rehta hai (Hostinger par install karne ki zaroorat nahi).
Isliye Hostinger ke **Web app (Node.js)** feature par yeh app chal jaati hai — Vercel ki zaroorat nahi.

Ek baar setup karne ke baad, aage website update karne ke liye sirf naya zip upload karna hota hai.

---

## 0. Ek baar: bundle taiyaar karo (apne computer par)

```bash
npm install                     # pehli baar
npm run build                   # React site -> client/dist
npm run hostinger:prepare       # hostinger-upload/ + hostinger-env/.env
```

Ban jaate hain teen cheezein:

| Cheez | Kaam |
| --- | --- |
| `hostinger-deploy.tar.gz` | Poora app (server + built site). **Yahi file upload karni hai** |
| `hostinger-upload/` | Wahi content folder ke roop me (check karne ke liye) |
| `hostinger-env/.env` | Production settings (DB URL, JWT secrets, domain). hPanel me **import** karna hai |

> `.tar.gz` hi use karo, Windows ka *Send to → Compressed (zipped) folder* ya `Compress-Archive` nahi:
> woh zip ke andar backslash (`client\dist`) paths daalte hain, jinhe Hostinger ka Linux build server
> ek hi flat file samajh leta hai aur build `package.json not found` par fail ho jaata hai.
> Archive ke root me `package.json` hona chahiye (`hostinger-upload/hostinger-upload/package.json` nahi).

---

## 1. Hostinger plan check (1 minute)

hPanel → **Websites** → **Create site / Add website** → agar **Web app (Node.js)** ka option dikhta hai, to plan
support karta hai. Node.js web apps Hostinger ke web aur cloud plans par available hain (Business/Cloud pakka;
bahut purane Web Single/Premium plans par nahi). Option na dikhe to plan upgrade karna padega — tab tak neeche
ke steps nahi chalenge.

## 2. Web app banao aur code upload karo

1. hPanel → **Websites** → **Create site** → **Web app**.
2. Domain chuno: `uniquecomputersthebestone.com` (ya jo domain Hostinger me hai).
3. Source: **Upload archive** → `hostinger-deploy.tar.gz` upload karo.
4. Deploy settings screen par (auto-detect galat ho to manually):

| Field | Value |
| --- | --- |
| Application type / Framework | **Express** (ya *Other*) |
| Node.js version | **24** |
| Root directory | `/` (khali) |
| Build command / Build script | `npm run build` |
| Output directory | **khali chhodo** (server app hai) |
| Entry file | `server/src/index.js` |
| Package manager | `npm` |

5. **Set environment variables** section me aage badho (Step 3) aur phir **Deploy** dabao.

Build 1–3 minute leta hai. Logs **Deployments** me dikhte hain. Build fail ho to log ka last part padho —
neeche troubleshooting table hai.

## 3. Environment variables import karo

Deploy screen par ya baad me **Environment variables** → **Import .env** → `hostinger-env/.env` upload karo.

Us file me yeh values hoti hain (values `.env` se aati hain, chat me kabhi paste nahi karni):

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas `mongodb+srv://…` string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | app ke secret (same rakho, warna logins logout ho jayenge) |
| `CLIENT_ORIGIN` | `https://uniquecomputersthebestone.com,https://www.uniquecomputersthebestone.com` |
| `APP_URL` | `https://uniquecomputersthebestone.com` |
| `OPENAI_API_KEY`, `RESEND_API_KEY`, `TWILIO_AUTH_TOKEN`, `WHATSAPP_APP_SECRET` | agar set hain to |

**`PORT` mat set karo** — Hostinger khud port deta hai, aur app `process.env.PORT` use karti hai.

Save karne par app redeploy hoti hai.

## 4. Atlas me Hostinger ko allow karo

MongoDB Atlas → **Network Access** → **Add IP Address** → `0.0.0.0/0` (Allow access from anywhere).
Hostinger ke outgoing IP badalte rehte hain, isliye yahi practical setting hai. DB user ke paas
`readWrite` role hona chahiye.

Check: browser me kholo `https://uniquecomputersthebestone.com/api/health` →
`{"success":true,"data":{"status":"ok","db":"connected"}}` dikhna chahiye.

## 5. Domain / DNS Vercel se Hostinger par le jao

Domain Hostinger ka hai, isliye DNS bhi wahin se control hota hai:

1. **Vercel** → Project → **Settings → Domains** → `uniquecomputersthebestone.com` aur `www` **remove** karo.
   (Warna Vercel dobara apne records likh sakta hai.)
2. hPanel → **Domains → DNS Zone Editor**:
   - `A` record for `@` → **Hostinger ka shared IP** (hPanel → Hosting plan details me "Shared IP address").
   - `CNAME` for `www` → `uniquecomputersthebestone.com`.
   - Vercel ke purane records (`76.76.21.21`, `cname.vercel-dns.com`) **delete** karo.
3. hPanel → **SSL** → domain par free SSL **install/force HTTPS** kar do.

DNS 10–60 minute me propagate hota hai.

## 6. Live check

| Kya | Kahan |
| --- | --- |
| Landing page + dashboard | `https://uniquecomputersthebestone.com` |
| API + database | `/api/health` → `db: connected` |
| Login | `/login` (business), `/login/super-admin`, `/login/staff` |
| Public chat widget | `/chat/demo` |

Pehli baar app khud database check karti hai: users na milen to demo workspace seed ho jaata hai. Aapke
Atlas me pehle se data hai, isliye seed nahi chalega — wahi logins kaam karenge jo pehle chalte the.

> Hostinger traffic na aane par process ko sleep karta hai. Sleep ke baad pehla request 2–5 second slow ho
> sakta hai, phir normal speed. Yeh expected hai.

## 7. Aage update kaise karein

```bash
git pull
npm run build
npm run hostinger:prepare
```

Naya `hostinger-deploy.tar.gz` banao → hPanel → **Deployments → Deployment settings → Upload new files** →
save & redeploy. Environment variables dobara set karne ki zaroorat nahi (woh save rehte hain).

Database ka data kabhi zip me nahi jaata — woh Atlas me rehta hai, isliye update se data safe rehta hai.

## Troubleshooting

| Problem | Wajah / fix |
| --- | --- |
| Build fail: `client/dist` ya `vite not found` | Build command `npm run build` rakho — yeh client dependencies khud install karta hai |
| App start hote hi band: `Refusing to start in production without secure configuration: …` | Environment variables me `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` missing hain |
| `/api/health` par `db":"disconnected"` | Atlas URI galat hai ya **Network Access** me `0.0.0.0/0` nahi hai |
| Site khulti hai par blank page | `client/dist` upload nahi hua — `npm run hostinger:prepare` dobara chalao (dist saath jaata hai) |
| Login ke baad turant logout | `CLIENT_ORIGIN`/`APP_URL` me `https://` wala asli domain hona chahiye, localhost nahi |
| `404` har page par | Entry file galat hai — `server/src/index.js` hona chahiye, output directory khali |
| Purani Vercel site khul rahi hai | DNS abhi Vercel par hai — Step 5 dobara karo, browser cache clear karo |
| Upload limit / archive bahut bada | Archive me `node_modules` nahi hona chahiye (script khud hi nahi daalta) |
| Build fail: `package.json` nahi mila | Galat archive (zip with backslashes) upload hua — `.tar.gz` use karo |

## Vercel se difference

| | Vercel | Hostinger (Node web app) |
| --- | --- | --- |
| API | Serverless function | Long-running Express process |
| Rate limits | Upstash optional | In-memory, single process — kaafi hai |
| Cold start | Function cold start | Sleep ke baad 2–5s |
| Deploy | Git push | Zip upload (ya Git import) |
| Database | Atlas | Wahi Atlas |

Yeh app pehle se dono tarah chalne ke liye likhi gayi hai — `vercel.json` bhi waisa hi rehta hai, isliye
Vercel dobara use karna ho to bhi kuch nahi badalna.
