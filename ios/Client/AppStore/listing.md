# NEON Client — App Store submission sheet

Everything App Store Connect asks for, written once. `review-notes.txt` beside
this file goes into **App Review Information → Notes** as it is, with
`{{DEMO_CODE}}` replaced at submission (a code is never committed).

## Still the studio's to choose
- Name on the store (suggested: **NEON Client**; 30 characters at most, and it must be free on the store)
- Bundle id (suggested: `com.neonjo.client`, what `project.yml` builds)
- Icon (the one in `Resources/Assets.xcassets` is a suggestion)
- Support URL (a page or a WhatsApp link that answers)
- The demo project and its permanent code (see "Before submitting")

## Listing
- **Subtitle:** Your interior design project
- **Category:** Lifestyle (secondary: Business)
- **Price:** Free. No in-app purchases.
- **Privacy Policy URL:** https://clients.neonjo.com/privacy
- **Copyright:** NEON Interior Design
- **Promotional text:** Follow your NEON interior design project from the first render to handover.
- **Keywords:** interior design,renders,drawings,BOQ,approvals,fit-out,Amman,Jordan,decor,architecture
- **Description:**

  NEON Client is the companion app for customers of NEON, an interior design and fit-out studio in Amman, Jordan.

  Browse NEON's selected work, or open your own project with the code the studio gives you:

  • Design gallery — every space in full-screen renders, with Before & After and tappable details
  • Drawings and documents — open plans and PDFs on your phone
  • Materials and furniture — what was chosen for your space
  • Quantities and proposal — the studio's breakdown for your project
  • Approvals — approve a design or ask for changes
  • Messages — write to the studio about your project
  • Notifications — know when a design is ready for your approval, when new photos or drawings arrive, and when the studio writes to you
  • NEON Points — a point for every square metre NEON designs for you, and 50 m² free at every 1,000

  English and Arabic. No account to create: your project code is all you need.

## Age rating
All "None" / "No": no violence, no mature content, no gambling, no web access, no user-generated content between users, no messaging between users (a message goes to the studio only). Expected rating: 4+.

## App Privacy (set in the web UI by the account holder)
"Data collected": **Yes**. Not used for tracking. All three: linked to the user, purpose **App Functionality**.
- Contact Info → **Name** (typed when answering an approval or writing to the studio)
- User Content → **Other User Content** (the message or note typed)
- Usage Data → **Product Interaction** (the project being opened; a capture attempt on a protected proposal)

This matches `Resources/PrivacyInfo.xcprivacy`.

## Export compliance
`ITSAppUsesNonExemptEncryption` is `false` in the Info.plist (HTTPS only), so no question is asked.

## Screenshots
6.9" iPhone, 1320 × 2868, nine in English and the same nine in Arabic, taken from the demo project (not protected): first screen, Our work, project home, gallery, picture viewer, approvals, proposal, materials, notifications. `-neonScreen work` at launch leaves the clock drawn light over the light page (the first screen under it still reports its cover); reached by tapping, as a customer does, it is dark.

## Before submitting
1. The live site has this branch deployed: `/api/client/portfolio`, `/api/client/secure-attempt`, `secured` in the project payload, and the updated `/privacy`.
2. The **demo project** exists on the live site: `DATABASE_URL=… npx tsx prisma/seed-review-demo.ts` on the studio's PC makes it (published, **not** "Share the Proposal Secured", content in every section, three approvals pending) and prints its code. Run it again before each review: it keeps the code and puts the approvals back to pending. Its code is not regenerated while the app is in review or on sale.
3. The portfolio has projects, so "Our work" is not empty. The studio's WhatsApp number (Portfolio in the admin menu) is optional: without it the app draws no contact button, and the review notes say so. Change that sentence in the notes when a number is set.
4. A release build runs on a real iPhone: sign in with the demo code, open every section, answer an approval, send a message, leave the project. On a protected project, a screenshot is blank.
5. The App Privacy answers above are saved in App Store Connect.
