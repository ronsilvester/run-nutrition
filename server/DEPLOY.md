<div dir="rtl">

# הקמת שרת גרמין ב-Google Cloud Run

ההקמה לוקחת בערך 20 דקות, פעם אחת. כל הפקודות רצות ב-Terminal של ה-Mac, מתוך התיקייה `server`.

**לפני שמתחילים:** האפליקציה צריכה להיות מפורסמת בכתובת https, למשל `https://<שם-משתמש>.github.io`. את הכתובת הזו מזינים בשלב 6. אם עוד אין כתובת, אפשר להקים קודם ולעדכן אחר כך (שלב 9).

## 1. התקנת כלי שורת הפקודה של Google Cloud

<div dir="ltr">

```bash
brew install --cask google-cloud-sdk
```

</div>

אם אין Homebrew, יש מתקין רגיל בכתובת cloud.google.com/sdk/docs/install.

## 2. התחברות עם חשבון הגוגל

<div dir="ltr">

```bash
gcloud auth login
```

</div>

## 3. יצירת פרויקט וחיוב
1. נכנסים ל-console.cloud.google.com ויוצרים פרויקט חדש, למשל `fuel-relay`. רושמים את **Project ID**.
2. **Billing:** מקשרים כרטיס אשראי. השימוש שלנו נמצא עמוק בתוך המסלול החינמי.
3. **חשוב: משדרגים לחשבון רגיל.** חשבון חדש נפתח כ"ניסיון חינם" ל-90 יום, ובסופו השירותים נעצרים. בראש המסוף לוחצים **Activate full account** (או Billing → Upgrade). השדרוג לא עולה כסף, אבל בלעדיו השרת ייעצר אחרי 90 יום.
4. **התראת תקציב:** ב-Billing → Budgets & alerts יוצרים תקציב של 1$ עם התראה במייל. ההתראה לא עוצרת שירותים, אבל תתריע מוקדם אם יופיע חיוב לא צפוי.

## 4. הגדרת הפרויקט והפעלת השירותים

<div dir="ltr">

```bash
gcloud config set project PROJECT_ID
```

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
```

</div>

## 5. יצירת קוד סודי

<div dir="ltr">

```bash
openssl rand -hex 24
```

</div>

שמרי את הפלט במנהל הסיסמאות. זה ה-APP_SECRET, ותצטרכי אותו בשלב 6 ובאפליקציה.

## 6. העלאת השרת
מחליפים את `APP_SECRET_HERE` בקוד מהשלב הקודם, ואת הכתובת בכתובת של האפליקציה:

<div dir="ltr">

```bash
gcloud run deploy fuel-relay --source . --region europe-west1 --allow-unauthenticated --max-instances 1 --memory 512Mi --set-env-vars "APP_SECRET=APP_SECRET_HERE,ALLOWED_ORIGINS=https://USERNAME.github.io"
```

</div>

- אם נשאלים "create Artifact Registry repository?", עונים Y.
- בסוף מופיעה כתובת כמו `https://fuel-relay-xxxxx.europe-west1.run.app`. זו **כתובת השרת**.
- `--allow-unauthenticated` אומר שהשרת נגיש מהאינטרנט. ההגנה עליו היא הקוד הסודי, ובנוסף השרת עונה רק לכתובת של האפליקציה.

בדיקה: הפקודה הבאה צריכה להחזיר `{"ok":true,"fake":false}`.

<div dir="ltr">

```bash
curl https://fuel-relay-xxxxx.europe-west1.run.app/health
```

</div>

**ניקוי עותקים ישנים (פעם אחת, אחרי ההעלאה הראשונה):** כל העלאה שומרת עותק של השרת. הפקודה הבאה משאירה רק את 2 העותקים האחרונים, כדי לא לעבור את האחסון החינמי:

<div dir="ltr">

```bash
gcloud artifacts repositories set-cleanup-policies cloud-run-source-deploy --location europe-west1 --policy cleanup-policy.json
```

</div>

## 7. התחברות לגרמין (מה-Mac, פעם אחת)
גרמין חוסמים לעיתים התחברות משרתי ענן, ולכן ההתחברות הראשונה נעשית מה-Mac:

<div dir="ltr">

```bash
python3 -m venv ~/.fuel-garmin && ~/.fuel-garmin/bin/pip install garminconnect==0.3.21
```

```bash
~/.fuel-garmin/bin/python login_once.py
```

</div>

הסקריפט מבקש מייל, סיסמה וקוד אימות (אם מוגדר), ומעתיק טוקן ללוח. הסיסמה נשלחת רק לגרמין ולא נשמרת בשום מקום.

## 8. חיבור האפליקציה
באפליקציה: פרופיל → חיבור לגרמין. מזינים:
- **כתובת השרת:** משלב 6
- **קוד סודי:** משלב 5
- **טוקן גרמין:** משלב 7. אם הטלפון מחובר לאותו Apple ID, אפשר פשוט להדביק, כי הלוח משותף בין המכשירים.

לוחצים "שמירה וסנכרון". הסנכרון הראשון מושך 30 ימים אחורה ולוקח כחצי דקה.

## 9. עדכונים בהמשך
**שינוי כתובת האפליקציה:**

<div dir="ltr">

```bash
gcloud run services update fuel-relay --region europe-west1 --update-env-vars "ALLOWED_ORIGINS=https://USERNAME.github.io"
```

</div>

**עדכון קוד השרת:** מריצים שוב את הפקודה משלב 6.

## 10. כתיבה חופשית עם בינה מלאכותית – Gemini (רשות)
השרת שולח ל-Gemini רק את הטקסט שכתבת ואת שמות המוצרים השמורים, בלי ערכים תזונתיים ובלי היסטוריה. המודל הוא `gemini-4-hydrogen`, שנמצא במסלול החינמי. **במסלול החינמי Google רשאים להשתמש בתוכן הזה לשיפור המוצרים שלהם.**

**א. מפתח:** נכנסים ל-aistudio.google.com עם חשבון הגוגל ולוחצים Get API key → Create API key. כדאי ליצור אותו **בפרויקט חדש** ולא בפרויקט של השרת (`fuel-relay`), כי לפרויקט של השרת מחובר אמצעי תשלום, ומפתח בפרויקט כזה עלול להיות במסלול בתשלום. את המפתח לא שולחים לאף אחד.

**ב. שמירת המפתח בכספת של Google Cloud.** הפקודה השנייה מחכה בשקט: מדביקים את המפתח (הוא לא יוצג על המסך) ולוחצים Enter.

<div dir="ltr">

```bash
gcloud services enable secretmanager.googleapis.com
```

```bash
read -s KEY && printf %s "$KEY" | gcloud secrets create gemini-key --data-file=- && unset KEY
```

```bash
PROJECT_NUMBER=$(gcloud projects describe $(gcloud config get-value project) --format='value(projectNumber)') && gcloud secrets add-iam-policy-binding gemini-key --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor
```

</div>

**ג. העלאת השרת המעודכן עם המפתח** (מתוך התיקייה `server`; ההגדרות הקיימות נשמרות):

<div dir="ltr">

```bash
gcloud run deploy fuel-relay --source . --region europe-west1 --update-secrets GEMINI_API_KEY=gemini-key:latest
```

</div>

**החלפת מפתח בהמשך:** <span dir="ltr">`read -s KEY && printf %s "$KEY" | gcloud secrets versions add gemini-key --data-file=- && unset KEY`</span>, ואז שוב הפקודה מסעיף ג.

## תקלות
| הודעה באפליקציה | מה לעשות |
|---|---|
| "צריך להתחבר מחדש לגרמין" | להריץ שוב את `login_once.py` ולהדביק טוקן חדש (פרופיל → עריכה / טוקן חדש) |
| "הקוד הסודי של השרת לא תואם" | לבדוק שהקוד באפליקציה זהה לזה שהוגדר בשלב 6 |
| "לא הצלחתי להגיע לשרת" | לבדוק את הכתובת, ושהכתובת של האפליקציה מופיעה ב-ALLOWED_ORIGINS |
| "הבינה המלאכותית עוד לא הוגדרה בשרת" | לבצע את שלב 10 |
| "המפתח של הבינה המלאכותית בשרת לא תקין" | ליצור מפתח חדש ולהחליף אותו (סוף שלב 10) |
| "צריך להתחבר מחדש" מיד אחרי טוקן חדש | ייתכן שגרמין חוסמים בקשות מ-Google Cloud. אפשר להריץ את השרת על ה-Mac, ונדבר על זה |

**על הטוקן:** הוא נשמר רק בטלפון, ונשלח לשרת בכל סנכרון. גרמין מחליפים אותו מדי פעם, והאפליקציה שומרת את החדש לבד. אם לא סנכרנת זמן רב (שבועות), ייתכן שתצטרכי להריץ שוב את הסקריפט.

</div>
