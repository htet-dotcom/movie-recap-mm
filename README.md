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

## သုံးပုံ
1. [Google AI Studio](https://aistudio.google.com/apikey) မှာ API key ယူပါ
2. App ကိုဖွင့်ပြီး key ထည့် → **Model စာရင်း ဆွဲယူမယ်** နှိပ်ပြီး model ရွေး
3. SRT ဖိုင်ထည့် → ရုပ်ရှင်နာမည် စစ်ကြည့်
4. အရှည် / လေသံ ရွေးပြီး **✨ ထုတ်မယ်** နှိပ်

## Link
https://htet-dotcom.github.io/movie-recap-mm/

## GitHub Pages ဖွင့်နည်း
**Settings → Pages → Source: Deploy from a branch → `main` / `(root)`** → Save

## လုံခြုံရေး
API key ကို မင်းရဲ့ browser `localStorage` ထဲမှာပဲ သိမ်းတယ်။ Google ရဲ့ API ဆီကိုပဲ တိုက်ရိုက်ပို့တယ်၊ တခြား server မရှိဘူး။
Key ကို repo ထဲမှာ ဘယ်တော့မှ မရေးထားပါနဲ့။

## ဖိုင်တွေ
```
index.html   ← app တစ်ခုလုံး (HTML + CSS + JS)
.nojekyll    ← GitHub Pages အတွက်
```
