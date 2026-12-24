import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { CookieSettingsButton } from '@/components/consent-analytics';
import { DisplaySettings } from '@/components/display-settings';
import { ApprovalDemo } from '@/components/landing/approval-demo';
import { MobileMenu } from '@/components/landing/mobile-menu';
import { WaitlistForm } from '@/components/landing/waitlist-form';
import { MAX_STEP, MONTHS_PER_STEP, formatUsd, stepCents } from '@/lib/billing';
import { LIMITS, MAX_PRICE_CENTS } from '@/lib/plans';
import styles from './landing.module.css';

const SUMMARY = 'PBOS shows a creator what needs attention, drafts the next step and waits for approval. Join the waitlist.';

export const metadata: Metadata = {
  title: { absolute: 'PBOS: one operating system for one creator' },
  description: SUMMARY,
  alternates: { canonical: '/' },
  openGraph: { type: 'website', siteName: 'PBOS', title: 'PBOS: one operating system for one creator', description: SUMMARY, url: '/' },
  twitter: { card: 'summary_large_image', title: 'PBOS: one operating system for one creator', description: SUMMARY },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FBFBFD' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
};

const NAV = [
  { href: '#features', label: 'Features' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
  { href: '/demo', label: 'Demo' },
] as const;

/** Facts about the product, not traction numbers. */
const PROOF = [
  { n: '0', label: 'posts without your approval' },
  { n: '$0', label: 'for the Free plan' },
  { n: '10 min', label: 'demo, no sign-up' },
] as const;

const STEPS = [
  { name: 'Add your work', text: 'Connect YouTube and Instagram, upload your TikTok Studio data file, or type in ideas, deals and invoices.' },
  { name: 'See what is flagged', text: 'Plain rules check your records. Each flag says why it is there.' },
  { name: 'Approve what goes out', text: 'Edit the draft, approve it, or leave it. You decide every time.' },
] as const;

const PRIVACY = [
  { name: 'Your records are yours', text: 'Each account is private, enforced in the database. Other creators cannot see your records.' },
  { name: 'The agent asks first', text: 'It can draft and create. Changing an existing record waits for your approval. It cannot publish, send, pay or delete.' },
  { name: 'No invented numbers', text: 'If data is missing, the screen says so. Estimates are labelled as estimates.' },
  { name: 'Leave when you like', text: 'Disconnect a platform, download your data or delete your account in Settings.' },
] as const;

const USES = [
  { name: 'You post short videos', text: 'Keep ideas and hooks in one place. Cut and caption in the browser.' },
  { name: 'You take brand deals', text: 'Track each deal from first message to paid, and see which invoices are late.' },
  { name: 'You run it alone', text: 'Open one screen and see the next thing to do, with the reason.' },
] as const;

const cap = (n: number | null, unit: string) => (n === null ? `Unlimited ${unit}` : `${n} ${unit}`);
const PLANS = [
  { name: 'Free', price: '$0', note: 'No card needed', lines: [cap(LIMITS.free.agent_run, 'agent requests a month'), cap(LIMITS.free.image, 'AI images a week'), cap(LIMITS.free.render, 'agent video render a month')] },
  { name: 'Pro', price: `From ${formatUsd(stepCents(0))}`, note: 'A month', lines: [cap(LIMITS.pro.agent_run, 'agent requests a month'), cap(LIMITS.pro.image, 'AI images a week'), cap(LIMITS.pro.render, 'agent video renders a month')] },
  { name: 'Max', price: formatUsd(MAX_PRICE_CENTS), note: 'A month', lines: [cap(LIMITS.max.agent_run, 'agent requests'), cap(LIMITS.max.image, 'AI images'), cap(LIMITS.max.render, 'agent video renders')] },
] as const;

const FAQ = [
  { q: 'When can I sign up?', a: 'Accounts are not open yet. Join the waitlist and we’ll email you when they are.' },
  { q: 'Who is PBOS for?', a: 'One creator running their own brand, especially with short videos. It is not built for agencies or teams sharing a workspace.' },
  { q: 'Which platforms does it work with?', a: 'YouTube and Instagram connect directly, to publish what you approve and to sync numbers. TikTok has no live connection yet because TikTok must approve the app first; until then you can upload the data file from TikTok Studio. We have no date for the live connection.' },
  { q: 'Will it post or email for me?', a: 'It posts to YouTube or Instagram only after you approve that post. It never sends email: it drafts, and you send.' },
  { q: 'Where does the AI come in?', a: 'The checks are plain rules run on your records. AI words the findings and writes drafts, and the in-app agent can make new ideas, drafts and images for you to review.' },
  { q: 'Can I try it now?', a: 'Yes. The 10-minute demo is a sample workspace with a countdown. It needs no sign-up, and it cannot post or connect anything.' },
] as const;

const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'PBOS',
  alternateName: 'Personal Brand Operating System',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  description: SUMMARY,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
};

const ICONS = {
  flag: 'M6 21V4m0 1h11l-2 4 2 4H6',
  draft: 'M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4',
  cut: 'M7 4v13a2 2 0 0 0 2 2h11M4 7h13a2 2 0 0 1 2 2v11',
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Feature({ icon, title, text, flip, children }: { icon: keyof typeof ICONS; title: string; text: string; flip?: boolean; children: React.ReactNode }) {
  return (
    <div className={`${styles.wrap} ${styles.feature} ${flip ? styles.flip : ''} ${styles.reveal}`}>
      <div>
        <span className={styles.icon}><Icon name={icon} /></span>
        <h3 className={styles.h3}>{title}</h3>
        <p className={styles.lead}>{text}</p>
      </div>
      <div className={styles.visual} aria-hidden="true">{children}</div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className={styles.page}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, '\\u003c') }} />
      <header className={styles.header}>
        <nav aria-label="Main" className={styles.nav}>
          <Link href="/" className={styles.wordmark}>PBOS</Link>
          <ul className={styles.navLinks}>
            {NAV.map((l) => <li key={l.href}><a href={l.href}>{l.label}</a></li>)}
          </ul>
          <Link href="/login" className={styles.signIn}>Sign in</Link>
          <a href="#waitlist" className={styles.pill}>Join waitlist</a>
          <MobileMenu links={[...NAV, { href: '/login', label: 'Sign in' }]} />
        </nav>
      </header>

      <main id="main" tabIndex={-1}>
        <section className={styles.hero}>
          <div className={styles.wrap}>
            <p className={styles.eyebrow}>For independent creators</p>
            <h1 className={styles.h1}>One operating system for one creator.</h1>
            <p className={styles.sub}>See what needs you, review the draft, and approve it. Nothing goes out alone.</p>
            <div id="waitlist" className={styles.anchor}>
              <WaitlistForm />
            </div>
            <p><Link href="/demo" className={styles.textLink}>Try the 10-minute demo</Link></p>
          </div>

          <figure className={styles.window}>
            <div className={styles.titlebar} aria-hidden="true"><i /><i /><i /><span>Today</span></div>
            <div className={styles.windowBody}>
              <ul className={styles.rows}>
                <li><b>Invoice for Northwind Coffee is 6 days late</b><span>$450 · due 16 December</span></li>
                <li><b>“Desk setup under $100” has no post</b><span>Idea saved 12 days ago</span></li>
                <li><b>Lumen Audio is waiting for a reply</b><span>Negotiating · 5 days in this stage</span></li>
              </ul>
              <div className={styles.side}>
                <p>Draft ready</p>
                <b>Follow-up to Northwind Coffee</b>
                <span>Hi Maya, a quick note about invoice 014…</span>
                <em>Waiting for you</em>
              </div>
            </div>
            <figcaption>Illustration with invented names and numbers.</figcaption>
          </figure>
        </section>

        <section aria-label="What to expect" className={styles.proof}>
          <ul className={styles.wrap}>
            {PROOF.map((p) => <li key={p.label}><b>{p.n}</b><span>{p.label}</span></li>)}
          </ul>
        </section>

        <section id="features" aria-labelledby="features-h" className={styles.section}>
          <h2 id="features-h" className={`${styles.wrap} ${styles.h2}`}>One daily loop.</h2>
          <Feature icon="flag" title="See what needs you" text="PBOS checks your posts, ideas, deals and invoices, and says why each item is flagged.">
            <p className={styles.chip}>Late invoice</p>
            <p className={styles.big}>6 days</p>
            <p>Northwind Coffee · $450</p>
          </Feature>
          <Feature icon="draft" title="Start from a draft" text="Get hook angles, captions and follow-up emails from your own records, ready to edit." flip>
            <p className={styles.chip}>Three angles</p>
            <p className={styles.line}>The mistake I made first</p>
            <p className={styles.line}>What $100 really buys</p>
            <p className={styles.line}>Watch this before you buy a desk</p>
          </Feature>
          <Feature icon="cut" title="Then make the video" text="Cut, join and caption short videos in your browser. Your footage stays on your device while you edit.">
            <div className={styles.timeline}><i /><i /><i /></div>
            <p>Intro · Demo · Ending</p>
          </Feature>
          <p className={`${styles.wrap} ${styles.also}`}>Also included: a deal pipeline, invoice tracking, analytics, image generation and a media library.</p>
        </section>

        <section aria-labelledby="approve-h" className={`${styles.section} ${styles.tint}`}>
          <div className={`${styles.wrap} ${styles.narrow} ${styles.reveal}`}>
            <h2 id="approve-h" className={styles.h2}>Nothing leaves without you.</h2>
            <p className={styles.sub}>Try it. This is the whole idea.</p>
            <ApprovalDemo />
          </div>
        </section>

        <section id="how-it-works" aria-labelledby="how-h" className={styles.section}>
          <div className={`${styles.wrap} ${styles.reveal}`}>
            <h2 id="how-h" className={styles.h2}>How it works.</h2>
            <ol className={styles.steps}>
              {STEPS.map((s) => <li key={s.name}><h3 className={styles.h4}>{s.name}</h3><p>{s.text}</p></li>)}
            </ol>
          </div>
        </section>

        <section aria-labelledby="privacy-h" className={`${styles.section} ${styles.tint}`}>
          <div className={`${styles.wrap} ${styles.reveal}`}>
            <h2 id="privacy-h" className={styles.h2}>Private by design. Quiet by default.</h2>
            <ul className={styles.columns}>
              {PRIVACY.map((p) => <li key={p.name}><h3 className={styles.h4}>{p.name}</h3><p>{p.text}</p></li>)}
            </ul>
            <p className={styles.center}><Link href="/privacy" className={styles.textLink}>Read the privacy policy</Link></p>
          </div>
        </section>

        <section aria-labelledby="uses-h" className={styles.section}>
          <div className={`${styles.wrap} ${styles.reveal}`}>
            <h2 id="uses-h" className={styles.h2}>Made for how you work.</h2>
            <ul className={styles.columns3}>
              {USES.map((u) => <li key={u.name}><h3 className={styles.h4}>{u.name}</h3><p>{u.text}</p></li>)}
            </ul>
          </div>
        </section>

        <section id="pricing" aria-labelledby="pricing-h" className={`${styles.section} ${styles.tint}`}>
          <div className={`${styles.wrap} ${styles.reveal}`}>
            <h2 id="pricing-h" className={styles.h2}>Start free.</h2>
            <p className={styles.sub}>Every plan has every feature. Plans differ in how much you can use.</p>
            <div className={styles.plans}>
              {PLANS.map((p) => (
                <div key={p.name}>
                  <h3 className={styles.h4}>{p.name}</h3>
                  <p className={styles.price}>{p.price}</p>
                  <p className={styles.fine}>{p.note}</p>
                  <ul>{p.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                </div>
              ))}
            </div>
            <p className={`${styles.fine} ${styles.center}`}>Pro drops by {formatUsd(stepCents(0) - stepCents(1))} every {MONTHS_PER_STEP} paid months, down to {formatUsd(stepCents(MAX_STEP))}. Daily safety limits apply to every plan.</p>
          </div>
        </section>

        <section id="faq" aria-labelledby="faq-h" className={styles.section}>
          <div className={`${styles.wrap} ${styles.narrow}`}>
            <h2 id="faq-h" className={styles.h2}>Questions.</h2>
            {FAQ.map((f) => (
              <details key={f.q} className={styles.faq}>
                <summary>{f.q}<span aria-hidden="true">+</span></summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="end-h" className={`${styles.section} ${styles.tint}`}>
          <div className={`${styles.wrap} ${styles.center}`}>
            <h2 id="end-h" className={styles.h2}>Be first in.</h2>
            <p><a href="#waitlist" className={styles.button}>Join the waitlist</a></p>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.wrap}>
          <p>PBOS, the Personal Brand Operating System.</p>
          <ul>
            {[['/blog', 'Blog'], ['/work-with-me', 'Work with me'], ['/privacy', 'Privacy policy'], ['/terms', 'Terms'], ['/cookies', 'Cookies'], ['/security', 'Security'], ['/data-deletion', 'Data deletion'], ['/accessibility', 'Accessibility']].map(([href, label]) => (
              <li key={href}><Link href={href}>{label}</Link></li>
            ))}
            <li><CookieSettingsButton className={styles.footerButton} /></li>
            <li><DisplaySettings align="right" /></li>
          </ul>
        </div>
      </footer>
    </div>
  );
}
