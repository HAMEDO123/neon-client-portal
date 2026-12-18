import SwiftUI

/// English and Arabic, chosen in the app and remembered. The English string is
/// the key, as on the client's web page (src/lib/client-i18n.tsx), and the
/// Arabic for anything both show is the website's own wording.
///
/// What the studio typed — a project's name, a caption, a material — is shown
/// as typed in either language; only the app's own words are translated.
final class Lang: ObservableObject {
    static let shared = Lang()

    @Published private(set) var code: String

    private init() {
        #if DEBUG
        if let forced = DebugRoute.language { code = forced; return }
        #endif
        if let saved = UserDefaults.standard.string(forKey: "neon.language") {
            code = saved
        } else {
            let device = Locale.preferredLanguages.first ?? "en"
            code = device.hasPrefix("ar") ? "ar" : "en"
        }
    }

    var isArabic: Bool { code == "ar" }
    var direction: LayoutDirection { isArabic ? .rightToLeft : .leftToRight }
    var locale: Locale { Locale(identifier: isArabic ? "ar_JO@numbers=latn" : "en_GB") }

    func set(_ next: String) {
        guard next != code else { return }
        UserDefaults.standard.set(next, forKey: "neon.language")
        code = next
    }

    func toggle() { set(isArabic ? "en" : "ar") }
}

/// The app's own words in the language it is in. `{n}`-style holes are filled
/// from `with`.
func T(_ key: String, _ with: [String: String] = [:]) -> String {
    var text = Lang.shared.isArabic ? (Arabic.words[key] ?? key) : key
    for (hole, value) in with { text = text.replacingOccurrences(of: "{\(hole)}", with: value) }
    return text
}

enum Arabic {
    static let words: [String: String] = [
        // Brand
        "APPS & INTERIOR DESIGN": "تطبيقات وتصميم داخلي",
        "Designed by NEON": "بتصميم NEON",
        "JOD": "د.أ",

        // The studio's work (the website's /work, in its words)
        "Our work": "أعمالنا",
        "See what NEON designs": "شاهد ما تصمّمه NEON",
        "No code yet?": "ما وصلك رمز بعد؟",
        "Message NEON": "راسل NEON",
        "Selected work": "أعمال مختارة",
        "We design homes, cafés and workplaces that feel as good as they look — from the first sketch to the last detail.":
            "نصمّم بيوتًا ومقاهي وأماكن عمل تُريح من يعيشها بقدر ما تُبهر من يراها — من أول رسمة إلى آخر تفصيل.",
        "Residential": "سكني",
        "Cafés & restaurants": "مطاعم ومقاهي",
        "Offices": "مكاتب",
        "Commercial": "تجاري",
        "A NEON interior, from the first idea to the last detail.": "تصميم داخلي من NEON، من أول فكرة إلى آخر تفصيل.",
        "Our work is on its way": "أعمالنا في الطريق",
        "NEON's projects will appear here.": "ستظهر مشاريع NEON هنا.",
        "Start a project": "ابدأ مشروعك",
        "Let's design your space.": "خلّينا نصمّم مساحتك.",
        "Tell us about your place and what you have in mind.": "احكيلنا عن مكانك وشو الفكرة اللي ببالك.",
        "Message us on WhatsApp": "راسلنا على واتساب",
        "Amman, Jordan": "عمّان، الأردن",

        // Code entry
        "Welcome to your project": "أهلًا بك في مشروعك",
        "Enter the code NEON sent you to open your designs, drawings and approvals.":
            "أدخل الرمز الذي أرسلته لك NEON لفتح تصاميمك ومخططاتك واعتماداتك.",
        "Project code": "رمز المشروع",
        "Open my project": "افتح مشروعي",
        "Opening…": "جارٍ الفتح…",
        "Paste": "لصق",
        "Your code is in the message NEON sent you, beside the project link.":
            "الرمز موجود في الرسالة التي أرسلتها لك NEON، بجانب رابط المشروع.",
        "The code has eight characters.": "الرمز مكوّن من ثمانية أحرف.",
        "You're offline. Check your connection and try again.": "لا يوجد اتصال. تحقق من الإنترنت وحاول مرة أخرى.",
        "العربية": "English",

        // Tabs
        "Project": "المشروع",
        "Gallery": "المعرض",
        "Approvals": "الموافقات",
        "Messages": "الرسائل",

        // Home
        "Welcome, {name}": "أهلًا، {name}",
        "Good morning, {name}": "صباح الخير، {name}",
        "Good afternoon, {name}": "مساء الخير، {name}",
        "Good evening, {name}": "مساء الخير، {name}",
        "Crafted for your project": "أُنجز لمشروعك",
        "Design photos": "صور التصميم",
        "The studio behind your project": "الاستوديو وراء مشروعك",
        "One studio.\nEvery detail.": "استوديو واحد.\nكل التفاصيل.",
        "Explore NEON's work": "استكشف أعمال NEON",
        "Sectors": "قطاع",
        "Projects": "مشروع",
        "Countries": "بلدان",
        "Notifications": "الإشعارات",
        "Notifications, {n} new": "الإشعارات، {n} جديد",
        "From NEON": "من NEON",
        "Everything NEON has told you about your project.": "كل ما أخبرتك به NEON عن مشروعك.",
        "Nothing yet": "لا شيء بعد",
        "When NEON has something for you, you'll find it here.": "عندما يكون لدى NEON شيء لك، ستجده هنا.",
        "New": "جديد",
        "Notifications are off on this phone.": "الإشعارات متوقفة على هذا الهاتف.",
        "Turn on": "تفعيل",
        "Know the moment it's ready": "اعرف لحظة جاهزيته",
        "NEON will tell you when a design, a drawing or a message arrives.": "ستخبرك NEON فور وصول تصميم أو مخطط أو رسالة.",
        "Turn on notifications": "تفعيل الإشعارات",
        "Not now": "ليس الآن",
        "On": "مفعّلة",
        "Off — turn on": "متوقفة — فعّلها",
        "NEON Points": "نقاط NEON",
        "points": "نقطة",
        "{n} m² free": "{n}\u{00A0}م² مجانًا",
        "{n} more points and {m} m² are on NEON.": "باقي {n} نقطة وتحصل على {m}\u{00A0}م² مجانًا من NEON.",
        "You have earned {n} m² free": "ربحت {n}\u{00A0}م² مجانًا",
        "Every metre counts": "كل متر محسوب",
        "Every square metre NEON designs for you is one point.": "كل متر مربع تصمّمه لك NEON = نقطة.",
        "Every {g} points earn you {m} m² free.": "كل {g} نقطة = {m}\u{00A0}م² مجانًا.",
        "Your points add up across all your projects with NEON.": "نقاطك تُجمع من كل مشاريعك مع NEON.",
        "To use what you have earned, tell the NEON team.": "لاستخدام ما ربحته، أخبر فريق NEON.",
        "Every square metre is a point. 1,000 points earn you 50 m² free.": "كل متر مربع بنقطة. كل 1000 نقطة = 50\u{00A0}م² مجانًا.",
        "Interior design studio · Amman": "استوديو تصميم داخلي · عمّان",
        "Your project": "مشروعك",
        "Protected": "محمي",
        "Project Journey": "رحلة المشروع",
        "{n}% Complete": "اكتمل {n}٪",
        "Stage {a} of {b}": "المرحلة {a} من {b}",
        "Delivery": "التسليم",
        "To be confirmed": "سيتم تأكيده لاحقًا",
        "Waiting for you": "بانتظارك",
        "{n} designs are ready for your approval": "{n} تصاميم جاهزة لاعتمادك",
        "One design is ready for your approval": "تصميم واحد جاهز لاعتمادك",
        "Review now": "راجع الآن",
        "Spaces": "المساحات",
        "See all": "عرض الكل",
        "{n} photos": "{n} صورة",
        "Project Sections": "أقسام المشروع",
        "Drawings": "المخططات",
        "Documents": "المستندات",
        "Materials": "المواد",
        "Furniture": "الأثاث",
        "BOQ": "جدول الكميات",
        "Pricing": "التسعير",
        "{n} files": "{n} ملفات",
        "{n} items": "{n} بنود",
        "Soon": "قريبًا",
        "About the project": "عن المشروع",
        "Client": "العميل",
        "Location": "الموقع",
        "Area": "المساحة",
        "Design Scope": "نطاق التصميم",
        "Latest from NEON": "آخر ما وصلك من NEON",
        "Updated just now": "تم التحديث الآن",

        // Pipeline statuses
        "Draft": "مسودة",
        "Internal Review": "مراجعة داخلية",
        "Sent to Client": "أُرسل للعميل",
        "Client Reviewing": "قيد مراجعة العميل",
        "Changes Requested": "طُلبت تعديلات",
        "Approved": "معتمد",
        "Execution": "قيد التنفيذ",
        "Completed": "مكتمل",
        "Archived": "مؤرشف",

        // Stages
        "Concept": "الفكرة",
        "Design Development": "تطوير التصميم",
        "3D Visualization": "التصوّر ثلاثي الأبعاد",
        "Technical Drawings": "المخططات التنفيذية",
        "Execution Pricing": "تسعير التنفيذ",
        "Final Approval": "الموافقة النهائية",
        "Handover": "التسليم النهائي",

        // Gallery
        "Explore": "استكشف",
        "Design Gallery": "معرض التصاميم",
        "Every space, rendered in detail. Tap any image to view it fullscreen.":
            "كل مساحة، مُصوَّرة بالتفصيل. اضغط أي صورة لعرضها بملء الشاشة.",
        "Renders coming soon": "الصور قادمة قريبًا",
        "The design gallery will appear here once NEON uploads the first renders.":
            "سيظهر معرض التصاميم هنا فور رفع NEON لأولى الصور.",
        "All": "الكل",
        "Before": "قبل",
        "After": "بعد",
        "Before & After": "قبل وبعد",
        "Details": "التفاصيل",
        "{a} of {b}": "{a} من {b}",

        // Drawings & documents
        "Review": "راجع",
        "Architectural, ceiling, electrical, HVAC, plumbing, and joinery documentation — organized and ready to review.":
            "مخططات معمارية وأسقف وكهرباء وتكييف وصحي ونجارة — مرتّبة وجاهزة للمراجعة.",
        "Drawings in progress": "المخططات قيد الإعداد",
        "Technical drawings will appear here once released by the design team.":
            "ستظهر المخططات التنفيذية هنا فور اعتمادها من فريق التصميم.",
        "Reference": "المرجع",
        "Document Center": "مركز المستندات",
        "Contracts, specifications, reports, and every reference file in one place.":
            "العقود والمواصفات والتقارير وكل الملفات المرجعية في مكان واحد.",
        "No documents yet": "لا توجد مستندات بعد",
        "Reference documents will appear here as they become available.":
            "ستظهر المستندات المرجعية هنا فور توفرها.",
        "Rev {r}": "مراجعة {r}",
        "Opening the file…": "جارٍ فتح الملف…",
        "This file couldn't be opened. Check your connection and try again.":
            "تعذّر فتح الملف. تحقق من الاتصال وحاول مرة أخرى.",
        "This kind of file can't be shown in the app. Ask NEON for a PDF copy.":
            "هذا النوع من الملفات لا يمكن عرضه في التطبيق. اطلب من NEON نسخة PDF.",
        "Try again": "حاول مرة أخرى",
        "Share": "مشاركة",
        "Page {a} of {b}": "صفحة {a} من {b}",

        // Materials & furniture
        "Material & Finish Board": "لوحة المواد والتشطيبات",
        "The materials, finishes, and surfaces selected for your space.": "المواد والتشطيبات والأسطح المختارة لمساحتك.",
        "Material board coming soon": "لوحة المواد قادمة قريبًا",
        "Selected materials and finishes will appear here.": "ستظهر المواد والتشطيبات المختارة هنا.",
        "Brand": "الماركة",
        "Model": "الموديل",
        "Color": "اللون",
        "Finish": "التشطيب",
        "Supplier": "المورّد",
        "Est. Quantity": "الكمية التقديرية",
        "Price": "السعر",
        "Specification": "المواصفات",
        "Used in": "مستخدم في",
        "Furniture & Product Schedule": "جدول الأثاث والمنتجات",
        "Every piece specified for your project, ready for procurement.": "كل قطعة محددة لمشروعك، جاهزة للتوريد.",
        "Furniture schedule coming soon": "جدول الأثاث قادم قريبًا",
        "Selected furniture and products will appear here.": "سيظهر الأثاث والمنتجات المختارة هنا.",
        "Qty": "الكمية",
        "Dimensions": "الأبعاد",
        "Space": "المساحة",

        // BOQ
        "Quantities & BOQ": "الكميات وجدول الكميات",
        "A complete breakdown of quantities and specifications for execution.": "تفصيل كامل للكميات والمواصفات للتنفيذ.",
        "BOQ will be available once finalized": "سيتوفر جدول الكميات فور اكتماله",
        "Quantities and specifications will appear here once the take-off is complete.":
            "ستظهر الكميات والمواصفات هنا فور اكتمال الحصر.",
        "Search items…": "ابحث عن بند…",
        "Estimated Total": "الإجمالي التقديري",
        "Nothing matches “{q}”.": "لا يوجد ما يطابق «{q}».",
        "Drawing": "المخطط",
        "Unit price": "سعر الوحدة",
        "Total": "الإجمالي",
        "Notes": "ملاحظات",

        // Pricing
        "Approve": "اعتمد",
        "Execution Proposal": "عرض التنفيذ",
        "A transparent breakdown of the investment required to bring this project to life.":
            "تفصيل شفاف للاستثمار المطلوب لإخراج هذا المشروع إلى النور.",
        "A detailed cost breakdown is available on request.": "التفصيل الكامل للتكاليف متاح عند الطلب.",
        "Optional Items": "بنود اختيارية",
        "Total Project Cost": "التكلفة الإجمالية للمشروع",
        "Execution scope, materials, labor & installation": "نطاق التنفيذ والمواد والعمالة والتركيب",
        "NEON hasn't shared pricing for this project yet.": "لم تشارك NEON تسعير هذا المشروع بعد.",
        "Pricing will appear here when it is ready.": "سيظهر التسعير هنا عندما يصبح جاهزًا.",
        "Optional": "اختياري",
        "Not included in the total": "غير مشمولة في الإجمالي",

        // Approvals
        "Design Approvals": "اعتمادات التصميم",
        "Review each milestone and let NEON know if it’s ready to move forward.":
            "راجع كل مرحلة وأخبر NEON إن كانت جاهزة للمضي قدمًا.",
        "No approvals needed yet": "لا توجد اعتمادات مطلوبة بعد",
        "Approval milestones will appear here as designs are ready for your review.":
            "ستظهر مراحل الاعتماد هنا عندما تصبح التصاميم جاهزة لمراجعتك.",
        "Pending Review": "بانتظار المراجعة",
        "Request Changes": "طلب تعديلات",
        "Approve Design": "اعتماد التصميم",
        "Are you sure you want to approve this design? This will be recorded with your name and today’s date.":
            "هل أنت متأكد من اعتماد هذا التصميم؟ سيتم تسجيله باسمك وتاريخ اليوم.",
        "Let NEON know what you’d like changed.": "أخبر NEON بما تود تغييره.",
        "Your Name": "اسمك",
        "What would you like changed?": "ما الذي تود تغييره؟",
        "Submitting…": "جارٍ الإرسال…",
        "Confirm Approval": "تأكيد الاعتماد",
        "Send to NEON": "إرسال إلى NEON",
        "Cancel": "إلغاء",
        "Your answer goes to NEON as soon as you send it. It can't be edited afterwards.":
            "إجابتك تصل إلى NEON فور إرسالها، ولا يمكن تعديلها بعد ذلك.",
        "Please say what needs changing.": "اكتب ما الذي يحتاج إلى تعديل.",
        "Approved by {name}": "اعتمده {name}",
        "Your note": "ملاحظتك",

        // Messages
        "Communicate": "تواصل",
        "Review & Feedback": "المراجعة والملاحظات",
        "Have a note or a change request? Send it directly to NEON.": "لديك ملاحظة أو طلب تعديل؟ أرسله مباشرة إلى NEON.",
        "Referring to (optional)": "بخصوص (اختياري)",
        "e.g. Kitchen Render": "مثال: صورة المطبخ",
        "Message NEON…": "اكتب إلى NEON…",
        "No messages yet — your feedback will appear here.": "لا توجد رسائل بعد — ستظهر ملاحظاتك هنا.",
        "NEON Team": "فريق NEON",
        "You": "أنت",
        "Resolved": "تم الحل",
        "About: {s}": "بخصوص: {s}",
        "Sending…": "جارٍ الإرسال…",
        "Add a subject": "أضف موضوعًا",

        // Protection
        "Protected content": "محتوى محمي",
        "This proposal is shared with you privately by NEON.": "هذا العرض مُشارَك معك بشكل خاص من NEON.",
        "Screen recording is on. Stop recording or mirroring to keep viewing.":
            "تسجيل الشاشة يعمل. أوقف التسجيل أو عرض الشاشة لمتابعة المشاهدة.",
        "Screenshots are off for this proposal": "لقطات الشاشة غير متاحة لهذا العرض",
        "NEON shared it with you privately. The attempt was recorded.": "شاركته NEON معك بشكل خاص. تم تسجيل المحاولة.",
        "Screenshots and screen recording are off for this proposal.": "لقطات الشاشة وتسجيلها غير متاحين لهذا العرض.",
        "CONFIDENTIAL": "سرّي",

        // Menu
        "Language": "اللغة",
        "Menu": "القائمة",
        "Leave this project": "الخروج من هذا المشروع",
        "You will need your code to open the project again.": "ستحتاج إلى رمزك لفتح المشروع مرة أخرى.",
        "Leave": "خروج",
        "Privacy": "الخصوصية",
        "Version {v}": "الإصدار {v}",
        "Done": "تم",
        "Close": "إغلاق",
        "Refresh": "تحديث",

        // Unavailable
        "Not available right now": "غير متاح حاليًا",
        "This project isn't published yet. Please check back soon.": "هذا المشروع لم يُنشر بعد. يرجى المحاولة لاحقًا.",
        "This project has been archived and is no longer available.": "تمت أرشفة هذا المشروع ولم يعد متاحًا.",
        "This project is no longer available. Ask NEON for a new code.": "هذا المشروع لم يعد متاحًا. اطلب من NEON رمزًا جديدًا.",
        "Use another code": "استخدم رمزًا آخر",
    ]
}
