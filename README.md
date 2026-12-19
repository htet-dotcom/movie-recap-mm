# 🎬 Movie Recap MM

ရုပ်ရှင် **SRT subtitle ဖိုင်** ကိုပေးလိုက်ရင် **Gemini** က ဇာတ်လမ်းတစ်ခုလုံးကို အစကနေ အဆုံးထိဖတ်ပြီး
TikTok / YouTube မှာ ပြောလို့ရမယ့် **မြန်မာလို ဇာတ်လမ်းပြော voice-over script** ကို ထုတ်ပေးတဲ့ web app။

## လုပ်နိုင်တာတွေ
- `.srt` / `.vtt` ဖိုင်ကို ဖတ်ပြီး `<i>`၊ `{\an8}`၊ subtitle site ကြော်ငြာတွေကို ဖယ်ရှင်းပေးတယ်
- Gemini API ကို browser ကနေ တိုက်ရိုက်ခေါ်တယ် (streaming — စာတွေ တဖြည်းဖြည်း ပေါ်လာမယ်)
- အရှည်ရွေးလို့ရ: TikTok တို (၁–၃ မိနစ်) / ၅–၇ မိနစ် / ၁၀–၁၅ မိနစ် / အပြည့်အစုံ
- ဇာတ်သိမ်းအထိပြော (သို့) ချန်ထား
- လေသံ ၄ မျိုး: TikTok hype / တည်ငြိမ် / ဟာသ / သည်းထိတ်ရင်ဖို
- ဗီဒီယိုဖြတ်ဖို့ အခန်းအချိန်မှတ် `[00:12:30]` တွေ ထည့်ပေးတယ်
- ခေါင်းစဉ် + hook စာကြောင်း
- Gemini app မှာ ကိုယ်တိုင် paste လုပ်ချင်ရင် **Prompt copy** ခလုတ်လည်း ပါတယ်
- Copy / `.txt` download

## Subtitle ရှာခြင်း (app ထဲမှာပဲ)
ရုပ်ရှင်နာမည် (သို့) IMDb ID (`tt1375666`) ရိုက်ပြီး **🔍 ရှာ** → ကားရွေး → subtitle တစ်ခုနှိပ်ရင် အလိုလို ထည့်ပေးတယ်။
- **Wyzie Subs** + **SubDL** ကို တစ်ပြိုင်နက် ရှာတယ်
- နှစ်ခုလုံးမှာ မတွေ့ရင် **OpenSubtitles** ကို အလိုလို ထပ်ရှာတယ် (တွေ့ရင်လည်း "OpenSubtitles မှာပါ ထပ်ရှာ" ခလုတ်ရှိတယ်)
- SubDL zip / season pack တွေကို ဖြည်ပေးတယ်။ Season + Episode ထည့်ထားရင် အဲ့ဒီအပိုင်းကို အလိုလိုရွေးပေးတယ်
- English / မြန်မာ ဘာသာ ရွေးလို့ရတယ်

## API Keys
| Key | ဘယ်မှာယူ |
|---|---|
| Gemini | https://aistudio.google.com/apikey |
| Wyzie Subs | https://sub.wyzie.io/redeem (free, Gmail လို) |
| SubDL | https://subdl.com (account → API) |
| OpenSubtitles | https://www.opensubtitles.com/consumers |

Key တွေကို app ရဲ့ **① API Keys** မှာ တစ်ခါထည့်ရင် browser ထဲမှာ သိမ်းပြီး နောက်တစ်ခါ အလိုလိုဖြည့်တယ်။
**📲 Setup link copy** နှိပ်ပြီး ကိုယ့်ဖုန်းကို ပို့ရင် ဖုန်းမှာလည်း key တွေ အလိုလိုဝင်သွားမယ် (link ကို ဘယ်သူ့ကိုမှ မမျှပါနဲ့)။

## Proxy (ပိုလုံခြုံ — key တွေ server ပေါ်မှာပဲ)
App ထဲမှာ `https://movie-recap-mm.generationteams2021.workers.dev` ကို built-in proxy အဖြစ် ထည့်ထားပြီးသား (`index.html` ထဲက `DEFAULT_PROXY`)။ ဘယ် device မှာဖွင့်ဖွင့် key ထည့်စရာမလို။

Browser ကနေ subtitle site တွေကို တိုက်ရိုက်ခေါ်လို့ "CORS" error တက်ရင် (သို့) key တွေကို ဖုန်းထဲ မထားချင်ရင် `worker.js` ကို Cloudflare Workers (free) မှာ တင်ပါ:
1. https://dash.cloudflare.com → **Workers & Pages → Create → Create Worker** → Deploy
2. **Edit code** → `worker.js` ထဲက စာအားလုံး paste → Deploy
3. **Settings → Variables and Secrets** မှာ Secret အဖြစ် ထည့်: `GEMINI_KEY`, `WYZIE_KEY`, `SUBDL_KEY`, `OS_KEY`
4. Worker URL (`https://xxx.workers.dev`) ကို app ရဲ့ **Proxy URL** မှာ ထည့် → key အကွက်တွေ ဗလာထားလို့ရပြီ

Worker က `https://htet-dotcom.github.io` ကလာတဲ့ request ကိုပဲ လက်ခံတယ် (`ALLOWED_ORIGIN` variable နဲ့ ပြောင်းလို့ရ)။

## အခမဲ့ မြန်မာအသံ — Howard (ကွန်ပျူတာပေါ်မှာ)
Video tab → **အသံစနစ်: Howard** ရွေးရင် ElevenLabs မလိုဘဲ ကိုယ့်ကွန်ပျူတာပေါ်မှာ အသံထုတ်တယ်။
- Model: [aungzaythant/Howard-0.6B](https://huggingface.co/aungzaythant/Howard-0.6B) (Apache-2.0), GGUF Q4_K_M + codec, [qwentts.cpp](https://github.com/ServeurpersoCom/qwentts.cpp) ရဲ့ `tts-server`
- ကွန်ပျူတာပေါ်မှာ **Start Howard TTS** ဖွင့်ထားရမယ် (`http://127.0.0.1:8765`, voice `howard`)
- App ကို **အဲ့ဒီကွန်ပျူတာပေါ်က browser** နဲ့ပဲ ဖွင့်ရမယ် — ဖုန်းကနေ `127.0.0.1` (ကွန်ပျူတာ) ကို မမြင်ရဘူး
- CPU နဲ့မို့ အသံ ၁ မိနစ်စာ ≈ ၂–၃ မိနစ် ကြာတယ်။ Word-by-word caption timing မပါ (စာလုံးအရေအတွက်နဲ့ ချိန်တယ်)

## အခမဲ့ မြန်မာ + English အသံ — Nara Mini 1 (Browser ထဲမှာတင်)
Video tab → **အသံစနစ်: Nara Mini 1** ရွေးရင် ဘာ software / `.bat` မှ run စရာမလိုဘဲ browser ထဲမှာတင် Kokoro-based ONNX model နဲ့ အသံ ၄ မျိုး (`shoon`, `thazin`, `ko-banyar`, `htet-myat`) ထုတ်နိုင်တယ်။
- Model: Uses Nara Mini v1 by Nara contributors ([YeeNyunn/nara-mini-v1](https://huggingface.co/YeeNyunn/nara-mini-v1), [naraaudio.app](https://naraaudio.app), Apache-2.0)
- `onnxruntime-web` (WASM) နဲ့ browser ထဲမှာတင် အလုပ်လုပ်တယ် (GitHub Pages / ဖုန်း / ကွန်ပျူတာ အကုန်သုံးနိုင်)
- ပထမဆုံးအကြိမ်သုံးရင် ONNX model (~190 MB) ကို browser cache (`CacheStorage`) ထဲ တစ်ခါပဲ download ဆွဲပြီး နောက်ပိုင်း အလိုလို ပြန်သုံးမယ်
- မြန်မာစာ + English စာလုံး + ကိန်းဂဏန်းတွေကို အသံထွက်ပေးတယ်

## 🎨 ElevenLabs Voice Design v4 — စာနဲ့ဖော်ပြပြီး အသံအသစ် ဖန်တီးခြင်း

Video tab → အသံစနစ် **ElevenLabs** ရွေးရင် အောက်မှာ **Voice Design v4** အပိုင်း ပေါ်လာမယ်။

- အသံ Mode ၅ မျိုး (Movie Review / TikTok Hype / ဇာတ်လမ်းပြော / သည်းထိတ်ရင်ဖို / ပုံမှန်စာဖတ်) ရွေးရင် ဖော်ပြချက် အလိုလိုဖြည့်ပေးတယ် — ကိုယ်တိုင်လည်း ပြင်ရေးလို့ရတယ်
- **🎨 အသံ ၃ ခု ဖန်တီးမယ်** နှိပ်ရင် ElevenLabs `eleven_ttv_v4` model နဲ့ အသံ ၃ ခု ထုတ်ပေးတယ် (credit က အစမ်းဖတ်မယ့် စာလုံးအရေအတွက်အတိုင်း ကုန်တယ်)
- နားထောင်ပြီး ကြိုက်တာကို **💾 သိမ်းပြီး သုံးမယ်** နှိပ်ရင် Voice စာရင်းထိပ်မှာ 🎨 ကိုယ်ပိုင်အသံ အဖြစ် ဝင်သွားပြီး တန်းသုံးလို့ရတယ် (Free plan ဆို ကိုယ်ပိုင်အသံ ၃ ခုပဲ သိမ်းလို့ရတယ်)
- Key က Worker proxy (`ELEVENLABS_KEY`) ကနေပဲ သွားတယ် — အသစ်ထည့်စရာ မလိုဘူး

## 🖼️ Thumbnail ပုံစံ Mode
Thumbnail tab မှာ **ပုံစံ Mode** ရွေးလို့ရတယ် (ရွေးထားတာ မှတ်ထားပေးတယ်) — Video ထုတ်ရင် ဒီပုံကိုပဲ သုံးမှာမို့ video ပုံပါ ဒီ mode အတိုင်း ထွက်တယ်:
- 🌃 **Neo-Noir Neon** — ဇာတ်လမ်းရဲ့ ခေတ်/နေရာ/အဝတ်အစားကို မပြောင်းဘဲ အမှောင်အလင်း၊ မြူ/မိုး၊ စိုစွတ်တဲ့ မြေပြင်နဲ့ ခရမ်း/အပြာ neon အလင်းပုံစံကိုပဲ ယူတယ်
- 🤖 **Cyberpunk အပြည့်** — ဘယ်ကားဖြစ်ဖြစ် neon မြို့ထဲက detective vs alien/machine ပုံစံအဖြစ် ပြောင်းဆွဲတယ်
- 🎬 **Cinematic ပုံမှန်** (default) — မူလပုံစံ

API prompt ရော Gemini app prompt ပါ ရွေးထားတဲ့ mode အတိုင်း ထွက်တယ်။

## ✨ Gemini Avatar (Video)
Avatar ရွေးချယ်မှုမှာ **✨ Gemini Avatar အသစ်** ပါတယ် — အသင့်ပါ 3D presenter **ကျား/မ နှစ်ပုံ** (headset + အဝါရောင်အဝတ် + အစိမ်းနောက်ခံ) ကို တန်းသုံးလို့ရပြီး၊ ကိုယ်လိုချင်တဲ့ ပုံစံ ရေးပြီး **Gemini နဲ့ အသစ်ထုတ်** နှိပ်ရင် သိမ်းထားတဲ့ Gemini key နဲ့ avatar ပုံအသစ် ဆွဲပေးတယ် (ရလာတဲ့ပုံကို browser မှာ သိမ်းထား)။ အရင် ကာတွန်း avatar လိုပဲ အသံနဲ့အတူ **ပါးစပ် lip sync** လှုပ်တယ်။

## ✨ အစက်လှိုင်း + Bloom effect (Video)
Video tab → Animation မှာ **အစက်လှိုင်း effect** နဲ့ **🌊 နောက်ပုံ အလှုပ် + Bloom အလင်း** (နှစ်ခုလုံး default ဖွင့်ထား) — HalftoneBloomEffect ပုံစံ: staggered halftone အစက်လှိုင်း (ပုံအလင်းအားအလိုက် အစက်အရွယ်ပြောင်း) ၆ စက္ကန့် တစ်ပတ် ပေါ်လာပြီး ပျောက်သွားတယ်၊ အလင်းပြင်းတဲ့နေရာတွေက bloom အဖြစ် နှစ်ချက် တောက်တက်တယ်၊ ပုံက မပျက်ဘဲ zoom ဖြည်းဖြည်းဆွဲပြီး ပြန်လျော့တယ်။ အစက်အားကောင်း slider နဲ့ ချိန်လို့ရပြီး preview မှာရော export video ထဲမှာပါ ပါတယ်။ စာတန်း/Avatar/QR ပေါ်မှာ မပေါ်ဘူး။

## Script ထုတ်ပုံ
1. ② မှာ subtitle ရှာ (သို့) `.srt` ဖိုင်ထည့် → ရုပ်ရှင်နာမည် စစ်ကြည့်
2. ③ မှာ အရှည် / လေသံ ရွေးပြီး **✨ ထုတ်မယ်** နှိပ်

## Link
https://htet-dotcom.github.io/movie-recap-mm/

## GitHub Pages ဖွင့်နည်း
**Settings → Pages → Source: Deploy from a branch → `main` / `(root)`** → Save

## လုံခြုံရေး
API key တွေကို မင်းရဲ့ browser `localStorage` ထဲမှာပဲ သိမ်းတယ် (သို့) Proxy သုံးရင် Cloudflare ပေါ်မှာပဲ ရှိတယ်။
Key ကို repo ထဲမှာ ဘယ်တော့မှ မရေးထားပါနဲ့။

## ဖိုင်တွေ
```
index.html   ← app တစ်ခုလုံး (HTML + CSS + JS)
nara_web.js  ← Nara Mini 1 browser-only ONNX + Burmese G2P module
worker.js    ← Cloudflare Worker proxy (မထားလည်းရ)
.nojekyll    ← GitHub Pages အတွက်
```
