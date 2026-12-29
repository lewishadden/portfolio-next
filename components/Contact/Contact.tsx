'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Icon } from '@iconify/react';
import { AnimatePresence, m } from 'framer-motion';
import { useLenis } from 'lenis/react';

import ContactForm from './ContactForm/ContactForm';
import { WorkingHours } from './WorkingHours/WorkingHours';
import { PageHead } from 'components/PageHead/PageHead';
import { illustrations } from 'components/World/StationFallback';
import { Reveal } from 'components/Motion/Reveal';
import { requestLaunch } from 'components/World/worldStore';

import { Contact as ContactProps, ContactInfo } from '@/types';

import './Contact.scss';

const toastAutoDismissMs = 8000;

/** When a message landed, in UK time (where it's read) */
const receivedTime = () =>
  new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/London',
  }).format(new Date());

/** The way the page leads with; the rest are listed under the form */
const isEmail = (info: ContactInfo) => info.name === 'Email';

/** Copies the address, for anyone whose browser has no mail program behind it */
const CopyEmail = ({ email }: { email: string }) => {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (permissions / insecure context): the link still works
    }
  };

  return (
    <button
      type="button"
      className={`contact__copy${copied ? ' contact__copy--done' : ''}`}
      onClick={copy}
      aria-label={copied ? 'Email address copied' : 'Copy email address'}
    >
      <Icon icon={copied ? 'ph:check-bold' : 'ph:copy-bold'} width={18} height={18} />
    </button>
  );
};

/** Another way to get in touch: a plain line, not a card */
const Channel = ({ info }: { info: ContactInfo }) => {
  const external = info.link?.startsWith('http');
  const body = (
    <>
      {/* The space keeps "Phone" and the number apart in the link's text, so the
          aria-label below still contains it (WCAG 2.5.3 Label in Name, which axe
          checks). The grid ignores it. */}
      <span className="contact__channel-name">{info.name}</span>{' '}
      <span className="contact__channel-value">{info.value}</span>
    </>
  );
  return (
    <li>
      {info.link ? (
        <Link
          href={info.link}
          prefetch={false}
          target={external ? '_blank' : undefined}
          rel={external ? 'noopener noreferrer' : undefined}
          className="contact__channel"
          aria-label={`${info.name}: ${info.value}${external ? ' (opens in a new tab)' : ''}`}
        >
          {body}
          {external && (
            <Icon icon="ph:arrow-up-right-bold" width={14} height={14} aria-hidden="true" />
          )}
        </Link>
      ) : (
        <span className="contact__channel">{body}</span>
      )}
    </li>
  );
};

export const Contact = ({ contact }: { contact: ContactProps }) => {
  const {
    label,
    tagline,
    contactInfo,
    sendAgain,
    error: genericError,
    rateLimited,
    success,
    close,
  } = contact;

  const [submitted, setSubmitted] = useState(false);
  const [receivedAt, setReceivedAt] = useState('');
  const [failed, setFailed] = useState(false);
  const [limited, setLimited] = useState(false);
  const errorContent = limited ? { ...genericError, ...rateLimited } : genericError;
  const email = contactInfo.items.find(isEmail);

  /**
   * The form's button has gone, and focus with it: moves both the reader and
   * the page to the confirmation. Stacked, that is the top of the page, where
   * it stands right under the Earth and the courier setting off for it
   */
  const lenis = useLenis();
  const showSuccess = useCallback(
    (heading: HTMLHeadingElement | null) => {
      if (!heading) return;
      heading.focus({ preventScroll: true });
      const wide = window.matchMedia('(min-width: 900px) and (min-aspect-ratio: 11 / 10)').matches;
      const target = wide
        ? window.scrollY + heading.getBoundingClientRect().top - window.innerHeight * 0.28
        : 0;
      const immediate = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (lenis) lenis.scrollTo(target, { immediate });
      else window.scrollTo(0, target);
    },
    [lenis]
  );

  const dismissToast = useCallback(() => setFailed(false), []);

  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(dismissToast, toastAutoDismissMs);
    return () => clearTimeout(timer);
  }, [failed, dismissToast]);

  return (
    <section
      id="contact"
      className={`page contact${submitted ? ' contact--sent' : ''}`}
      aria-labelledby="contact-heading"
    >
      <PageHead
        id="contact-heading"
        index="05"
        label={label}
        title="Let’s"
        accent="connect"
        illustration={illustrations.earth}
        sub={tagline}
      >
        <Reveal delay={0.24} className="contact__lead">
          {email && (
            <p className="contact__email">
              <a href={email.link}>{email.value}</a>
              <CopyEmail email={email.value} />
            </p>
          )}
          <p className="contact__promise">{contactInfo.description}</p>
        </Reveal>
      </PageHead>

      {/* The Earth stays in view beside the column, and a message leaves for it (stations/ContactStation) */}
      <div className="contact__body" data-world-section="message">
        <Reveal as="section" className="contact__message" aria-labelledby="contact-message">
          <AnimatePresence mode="wait" initial={false}>
            {submitted ? (
              <m.div
                key="success"
                className="contact__success"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
              >
                <h2 id="contact-message" className="contact__title" tabIndex={-1} ref={showSuccess}>
                  {success.headerText}
                </h2>
                <p className="contact__success-text">{success.bodyText}</p>
                {receivedAt && (
                  <p className="contact__success-log">Received at {receivedAt}, UK time.</p>
                )}
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => setSubmitted(false)}
                >
                  <Icon icon={sendAgain.icon} width={18} height={18} aria-hidden="true" />
                  <span>{sendAgain.text}</span>
                </button>
              </m.div>
            ) : (
              <m.div
                key="form"
                className="contact__compose"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              >
                <h2 id="contact-message" className="contact__title">
                  Send a message
                </h2>
                <ContactForm
                  contact={contact}
                  onSuccess={() => {
                    setFailed(false);
                    setReceivedAt(receivedTime());
                    setSubmitted(true);
                    requestLaunch();
                  }}
                  onFail={(response) => {
                    setLimited(response.status === 429);
                    setFailed(true);
                  }}
                />
              </m.div>
            )}
          </AnimatePresence>
        </Reveal>

        <Reveal className="contact__details">
          <WorkingHours />
          <section aria-labelledby="contact-elsewhere">
            <h2 id="contact-elsewhere" className="contact__subtitle">
              Elsewhere
            </h2>
            <address>
              <ul className="contact__channels">
                {contactInfo.items
                  .filter((info) => !isEmail(info))
                  .map((info) => (
                    <Channel key={info.name} info={info} />
                  ))}
              </ul>
            </address>
          </section>
        </Reveal>
      </div>

      <AnimatePresence>
        {failed && (
          <m.div
            className="contact__toast"
            role="alert"
            initial={{ opacity: 0, y: 40, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            <Icon icon={errorContent.icon} className="contact__toast-icon" aria-hidden="true" />
            <div className="contact__toast-text">
              <strong>{errorContent.headerText}</strong>
              <p>{errorContent.bodyText}</p>
            </div>
            <button
              className="contact__toast-close"
              onClick={dismissToast}
              aria-label={close.ariaLabel}
              type="button"
            >
              <Icon icon={close.icon} aria-hidden="true" />
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </section>
  );
};

export default Contact;
