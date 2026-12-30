import type { Metadata, Viewport } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { CookieSettingsButton } from '@/components/consent-analytics';
import { DisplaySettings } from '@/components/display-settings';
import { ApprovalDemo } from '@/components/landing/approval-demo';
import { PointerGlow } from '@/components/landing/pointer-glow';
import { QueueDemo } from '@/components/landing/queue-demo';
import { MobileMenu } from '@/components/landing/mobile-menu';
import { Shot } from '@/components/landing/shot';
import { Story, type StoryStep } from '@/components/landing/story';
import { WaitlistForm } from '@/components/landing/waitlist-form';
import { MAX_STEP, MONTHS_PER_STEP, formatUsd, stepCents } from '@/lib/billing';
import { LIMITS, MAX_PRICE_CENTS } from '@/lib/plans';
import { SPOTS_PER_FRIEND } from '@/lib/waitlist';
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
    { media: '(prefers-color-scheme: light)', color: '#140730' },
    { media: '(prefers-color-scheme: dark)', color: '#0C031F' },
  ],
};

const NAV = [
  { href: '#features', label: 'Features' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
  { href: '/demo', label: 'Demo' },
] as const;

/** Promises the product keeps in code, not traction numbers. */
const GUARDRAILS = ['Never posts without your approval', 'Never sends your email for you', 'Never invents numbers', 'Your records stay private'] as const;

const shot = (name: string, width: number, height: number) => ({ image: `/landing/${name}.webp`, width, height });

const STEPS: ReadonlyArray<StoryStep> = [
  { name: 'Scan', text: 'PBOS reads your ideas, posts, deals, invoices and connected accounts.', alt: 'Dashboard counting sample ideas, posts, deals and unpaid invoices', shot: 'today', width: 1600, height: 1000, phone: [780, 1520] },
  { name: 'Flag', text: 'Plain rules, not a model’s opinion, mark what needs attention: a late invoice, a deal that has not moved.', alt: 'List of findings from sample records', shot: 'flag', width: 1200, height: 502, phone: [780, 1138] },
  { name: 'Suggest', text: 'You get one to three next actions, each with the reason and the record it came from.', alt: 'Suggested actions with reasons', shot: 'suggest', width: 1200, height: 621, phone: [780, 1200] },
  { name: 'Draft', text: 'For the most valuable one, PBOS writes a draft. You edit it, then use it. Nothing is sent without your approval.', alt: 'A drafted payment reminder, ready to edit', shot: 'draft', width: 1200, height: 490, phone: [780, 889] },
  { name: 'Learn', text: 'Ignore the same suggestion twice and it pauses for 14 days. The flag stays visible, and PBOS says when it re-ranks something.', alt: 'Suggestions, each with an Ignore button', shot: 'suggest', width: 1200, height: 621, phone: [780, 1200] },
];

/** The seven areas, with where the daily loop and the Agent meet each one. */
const AREAS = [
  { name: 'Dashboard', tag: 'The loop', text: 'Where flags, suggestions and drafts appear each day.', ...shot('today', 1600, 1000) },
  { name: 'Agent', tag: 'On request', text: 'Ask for something specific. It drafts, and waits before changing a record.', ...shot('agent', 1200, 888) },
  { name: 'Ideation', tag: 'Checked daily', text: 'Ideas and hooks, with a flag for ones left waiting.', ...shot('ideas', 1200, 888) },
  { name: 'Posting and analytics', tag: 'Checked daily', text: 'Approve posts, and see numbers the platforms report.', ...shot('analytics', 1200, 888) },
  { name: 'Deals', tag: 'Checked daily', text: 'Each brand deal from first message to paid.', ...shot('deals', 1200, 888) },
  { name: 'Revenue', tag: 'Checked daily', text: 'Invoices you track, and which ones are late.', ...shot('revenue', 1200, 888) },
  { name: 'Studio and AI images', tag: 'Supporting tools', text: 'Make the video or picture for an idea. Not part of the daily checks. The picture above is an illustration.', image: null, width: 0, height: 0 },
] as const;

const FIRST = [
  { name: 'Add your work, or open the demo', text: 'The demo is already loaded with sample records. In your own account, connect YouTube or Instagram, or type in ideas, deals and invoices.' },
  { name: 'See your first flag', text: 'Flags come from your records, so the first useful one appears once there is something to check, such as an invoice with a due date.' },
  { name: 'Review your first draft', text: 'Edit it, then approve a post or copy an email to send yourself.' },
] as const;

const WONT = ['Publish without your approval', 'Send email for you', 'Pay, or collect money, on your behalf', 'Delete your records through the Agent', 'Invent numbers when data is missing', 'Share your records with other creators'] as const;

const FOOTER: ReadonlyArray<{ title: string; links: ReadonlyArray<readonly [string, string]> }> = [
  { title: 'Product', links: [['/demo', '10-minute demo'], ['/blog', 'Blog'], ['/work-with-me', 'Work with me'], ['/login', 'Sign in']] },
  { title: 'Legal', links: [['/privacy', 'Privacy policy'], ['/terms', 'Terms'], ['/refunds', 'Refunds'], ['/cookies', 'Cookies']] },
  { title: 'Trust', links: [['/security', 'Security'], ['/data-deletion', 'Data deletion'], ['/accessibility', 'Accessibility']] },
];

const PRIVACY_LINE = 'Each account is private, enforced in the database. You can disconnect a platform, download your data or delete your account in Settings.';

const cap = (n: number | null, unit: string) => (n === null ? `Unlimited ${unit}` : `${n} ${unit}`);
const PLANS = [
  { name: 'Free', price: '$0', note: 'No card needed', use: 'About one agent request each weekday.', lines: [cap(LIMITS.free.agent_run, 'agent requests a month'), cap(LIMITS.free.image, 'AI images a week'), cap(LIMITS.free.render, 'agent video render a month')] },
  { name: 'Pro', price: `From ${formatUsd(stepCents(0))}`, note: 'A month', use: 'About five agent requests a day and two or three videos a week.', lines: [cap(LIMITS.pro.agent_run, 'agent requests a month'), cap(LIMITS.pro.image, 'AI images a week'), cap(LIMITS.pro.render, 'agent video renders a month')] },
  { name: 'Max', price: formatUsd(MAX_PRICE_CENTS), note: 'A month', use: 'Choose it if you would run out on Pro: no weekly or monthly caps.', lines: [cap(LIMITS.max.agent_run, 'agent requests'), cap(LIMITS.max.image, 'AI images'), cap(LIMITS.max.render, 'agent video renders')] },
] as const;

const FAQ = [
  { q: 'When can I sign up?', a: 'Accounts are not open yet. Join the waitlist and we’ll email you when they are.' },
  { q: 'Who is PBOS for?', a: 'One creator running their own brand, especially with short videos. It is not built for agencies or teams sharing a workspace.' },
  { q: 'Which platforms does it work with?', a: 'YouTube and Instagram connect directly, to publish what you approve and to sync numbers. TikTok has no live connection yet because TikTok must approve the app first; until then you can upload the data file from TikTok Studio. We have no date for the live connection.' },
  { q: 'Will it post or email for me?', a: 'It posts to YouTube or Instagram only after you approve that post. It drafts email, and if you connect Gmail it can send one after you approve that message.' },
  { q: 'Where does the AI come in?', a: 'The checks are plain rules run on your records. AI words the findings and writes drafts, and the in-app agent can make new ideas, drafts and images for you to review.' },
  { q: 'Can I try it now?', a: 'Yes. The 10-minute demo is a sample workspace with a countdown. It needs no sign-up, and it cannot post or connect anything.' },
  { q: 'What should I expect in the first 10 minutes?', a: 'In the demo, flags and a draft are on the first screen. In your own account, PBOS can only check what you have connected or typed in.' },
  { q: 'Are there limits on Max?', a: 'No weekly or monthly caps. Daily safety limits still apply to every plan, to stop runaway costs and abuse.' },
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

export default function LandingPage() {
  return (
    <div className={styles.page}>
      <div className={styles.progress} aria-hidden="true" />
      <PointerGlow />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, '\\u003c') }} />
      <header className={styles.header}>
        <nav aria-label="Main" className={styles.nav}>
          <Link href="/" className={styles.wordmark}><Image src="/landing/mark.svg" width={24} height={24} alt="" unoptimized />PBOS</Link>
          <ul className={styles.navLinks}>
            {NAV.map((l) => <li key={l.href}><a href={l.href}>{l.label}</a></li>)}
          </ul>
          <a href="#waitlist" className={styles.pill}>Join waitlist</a>
          <MobileMenu links={[...NAV, { href: '/login', label: 'Sign in' }]} />
        </nav>
      </header>

      <main id="main" tabIndex={-1}>
        <section className={styles.hero}>
          <div className={styles.wrap}>
            <p className={styles.eyebrow}>PBOS, your Personal Brand Operating System</p>
            <h1 className={styles.h1}>One operating system for one creator.</h1>
            <p className={styles.sub}>Ideas, posts, brand deals and invoices in one place. Connects to YouTube and Instagram. Nothing goes out without your OK.</p>
            <div id="waitlist" className={styles.anchor}>
              <WaitlistForm />
            </div>
            <p><Link href="/demo" className={styles.ghost}>Try the 10-minute demo, no sign-up</Link></p>
          </div>

          <figure className={styles.window}>
            <div className={styles.titlebar} aria-hidden="true"><i /><i /><i /><span>Today</span></div>
            <Shot className={styles.heroShot} name="today" width={1600} height={1000} phone={[780, 1520]} priority alt="The PBOS dashboard in the demo workspace: counts of ideas, posts, deals and invoices above a list of findings" />
            <figcaption>The real dashboard, in the demo workspace. Example, not real data.</figcaption>
          </figure>
        </section>

        <section aria-label="Guardrails" className={styles.badges}>
          <ul className={styles.wrap}>
            {GUARDRAILS.map((g) => <li key={g}>{g}</li>)}
          </ul>
        </section>

        <section id="how-it-works" aria-labelledby="how-h" className={styles.section}>
          <h2 id="how-h" className={`${styles.wrap} ${styles.h2}`}>One daily loop.</h2>
          <Story steps={STEPS} />
        </section>

        <section id="features" aria-labelledby="features-h" className={`${styles.section} ${styles.tint}`}>
          <div className={styles.wrap}>
            <h2 id="features-h" className={styles.h2}>Seven areas, one screen.</h2>
            <p className={styles.sub}>The loop checks your records and reports on the Dashboard. The Agent is for when you want to ask.</p>
            <ul className={styles.areas}>
              {AREAS.map((a) => (
                <li key={a.name} className={`${styles.reveal} ${styles.fx}`} data-fx>
                  {a.image ? <Image src={a.image} width={a.width} height={a.height} alt={`${a.name} in the demo workspace, with example data`} sizes="(max-width: 48rem) 100vw, 34rem" /> : <div className={styles.timeline} aria-hidden="true"><i /><i /><i /></div>}
                  <div>
                    <p className={styles.chip}>{a.tag}</p>
                    <h3 className={styles.h4}>{a.name}</h3>
                    <p>{a.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className={`${styles.fine} ${styles.center}`}>Screens show the demo workspace. Example, not real data.</p>
          </div>
        </section>

        <section aria-labelledby="demo-h" className={styles.section}>
          <div className={`${styles.wrap} ${styles.center} ${styles.reveal}`}>
            <h2 id="demo-h" className={styles.h2}>Try it before you join.</h2>
            <p className={styles.sub}>Change a sample invoice or deal and watch the findings update. No sign-up.</p>
            <p><Link href="/demo" className={styles.button}>Try the 10-minute demo</Link></p>
          </div>
        </section>

        <section aria-labelledby="first-h" className={`${styles.section} ${styles.tint}`}>
          <div className={`${styles.wrap} ${styles.narrow}`}>
            <h2 id="first-h" className={styles.h2}>Your first 10 minutes.</h2>
            <ol className={styles.path}>
              {FIRST.map((f) => <li key={f.name} className={styles.reveal}><h3 className={styles.h4}>{f.name}</h3><p>{f.text}</p></li>)}
            </ol>
          </div>
        </section>

        <section aria-labelledby="wont-h" className={styles.section}>
          <div className={`${styles.wrap} ${styles.narrow}`}>
            <h2 id="wont-h" className={styles.h2}>What PBOS will not do.</h2>
            <ul className={styles.wont}>
              {WONT.map((w) => <li key={w} className={styles.reveal}>{w}</li>)}
            </ul>
            <p className={styles.sub}>Try the approval step. This is the whole idea.</p>
            <ApprovalDemo />
            <p className={styles.sub}>{PRIVACY_LINE}</p>
            <p className={styles.center}><Link href="/privacy" className={styles.textLink}>Read the privacy policy</Link></p>
          </div>
        </section>

        <section id="pricing" aria-labelledby="pricing-h" className={`${styles.section} ${styles.tint}`}>
          <div className={`${styles.wrap} ${styles.reveal}`}>
            <h2 id="pricing-h" className={styles.h2}>Start free.</h2>
            <p className={styles.sub}>Every plan has every feature. Plans differ in how much you can use.</p>
            <div className={styles.plans}>
              {PLANS.map((p) => (
                <div key={p.name} className={styles.fx} data-fx>
                  <h3 className={styles.h4}>{p.name}</h3>
                  <p className={styles.price}>{p.price}</p>
                  <p className={styles.fine}>{p.note}</p>
                  <p className={styles.use}>{p.use}</p>
                  <ul>{p.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                </div>
              ))}
            </div>
            <div className={styles.example}>
              <h3 className={styles.h4}>How the Pro price falls</h3>
              <p>Every {MONTHS_PER_STEP} paid months it drops by {formatUsd(stepCents(0) - stepCents(1))}, down to {formatUsd(stepCents(MAX_STEP))}.</p>
              <ul>
                <li><span>Months 1 to {MONTHS_PER_STEP}</span><b>{formatUsd(stepCents(0))}</b></li>
                <li><span>Months {MONTHS_PER_STEP + 1} to {MONTHS_PER_STEP * 2}</span><b>{formatUsd(stepCents(1))}</b></li>
                <li><span>After one year</span><b>{formatUsd(stepCents(12 / MONTHS_PER_STEP))}</b></li>
                <li><span>From month {MAX_STEP * MONTHS_PER_STEP + 1}</span><b>{formatUsd(stepCents(MAX_STEP))}</b></li>
              </ul>
            </div>
            <p className={`${styles.fine} ${styles.center}`}>Daily safety limits on every plan: 30 agent runs, 30 agent web searches and 25 agent emails.</p>
          </div>
        </section>

        <section aria-labelledby="queue-h" className={styles.section}>
          <div className={`${styles.wrap} ${styles.narrow} ${styles.reveal}`}>
            <h2 id="queue-h" className={styles.h2}>Your place in line.</h2>
            <ol className={styles.queueSteps}>
              <li><b>Join</b><span>Enter your email before we open.</span></li>
              <li><b>See your number</b><span>You get your place and your own invite link.</span></li>
              <li><b>Move up</b><span>{SPOTS_PER_FRIEND} spots for each friend who joins with your link and confirms their email.</span></li>
            </ol>
            <div data-fx><QueueDemo /></div>
            <p className={styles.center}><a href="#waitlist" className={styles.button}>Get your place</a></p>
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

        <section aria-labelledby="end-h" className={`${styles.section} ${styles.finale}`}>
          <div className={`${styles.wrap} ${styles.center}`}>
            <h2 id="end-h" className={styles.h2}>Be first in.</h2>
            <p><a href="#waitlist" className={styles.button}>Join the waitlist</a></p>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.wrap}>
          <div className={styles.footCols}>
            <p><b>PBOS</b><br />The Personal Brand Operating System.</p>
            {FOOTER.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <p><b>{col.title}</b></p>
                <ul>{col.links.map(([href, label]) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul>
              </nav>
            ))}
          </div>
          <ul className={styles.footBar}>
            <li><CookieSettingsButton className={styles.footerButton} /></li>
            <li><DisplaySettings align="right" /></li>
          </ul>
        </div>
      </footer>
    </div>
  );
}
