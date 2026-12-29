'use client';

import { useEffect, useRef, useState } from 'react';
import { Formik, useFormikContext } from 'formik';
import { object, string } from 'yup';
import { Icon } from '@iconify/react';

import { setTransmitting } from 'components/World/worldStore';
import { contactLimits, emailPattern, honeypotField } from 'utils/contactValidation';

import { Contact as ContactProps } from '@/types';

import type { FormikHelpers } from 'formik';
import type { ContactPayload } from 'utils/contactValidation';

import './ContactForm.scss';

interface ContactFormProps {
  contact: ContactProps;
  onSuccess: () => void;
  onFail: (response: Response) => void;
}

/** The inputs' ids, in the order they appear in the form */
const fieldIds: Record<keyof ContactPayload, string> = {
  firstName: 'formFirstName',
  lastName: 'formLastName',
  email: 'formEmail',
  message: 'formMessage',
};
const fields = Object.keys(fieldIds) as (keyof ContactPayload)[];

/** An attempt to send that found mistakes (the form's or the server's) moves focus to the first */
function FocusFirstError() {
  const { errors, isSubmitting } = useFormikContext<ContactPayload>();
  const wasSubmitting = useRef(false);
  useEffect(() => {
    const finished = wasSubmitting.current && !isSubmitting;
    wasSubmitting.current = isSubmitting;
    const first = finished && fields.find((field) => errors[field]);
    if (first) document.getElementById(fieldIds[first])?.focus();
  }, [isSubmitting, errors]);
  return null;
}

/** The fields the server turned down, if that's what its response says */
async function rejectedFields(response: Response) {
  if (response.status !== 400) return null;
  const body = (await response.json().catch(() => null)) as {
    errors?: Partial<ContactPayload>;
  } | null;
  const errors = body?.errors;
  return errors && fields.some((field) => errors[field]) ? errors : null;
}

const ContactForm = ({ contact, onSuccess, onFail }: ContactFormProps) => {
  const { submitting, send } = contact;

  const [loading, setLoading] = useState(false);
  // When the form appeared, on the page's own stopwatch (performance.now(),
  // not the device clock, which can be wrong): the API treats near-instant
  // submissions as bots
  const shownAt = useRef(0);
  const honeypotRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    shownAt.current = performance.now();
  }, []);

  const maxMessageLength = contactLimits.message;

  const formSchema = object().shape({
    firstName: string()
      .trim()
      .required('Enter your first name')
      .max(contactLimits.name, `First name must be ${contactLimits.name} characters or fewer`),
    lastName: string()
      .trim()
      .required('Enter your last name')
      .max(contactLimits.name, `Last name must be ${contactLimits.name} characters or fewer`),
    email: string()
      .trim()
      .required('Enter your email')
      .max(contactLimits.email, 'Enter a shorter email address')
      .matches(emailPattern, {
        message: 'Enter a valid email address',
        excludeEmptyString: true,
      }),
    message: string()
      .trim()
      .required('Please write a message')
      .max(maxMessageLength, `Message must be ${maxMessageLength} characters or fewer`),
  });

  const handleSubmit = async (
    { firstName, lastName, email, message }: ContactPayload,
    { setErrors }: FormikHelpers<ContactPayload>
  ) => {
    setLoading(true);
    // The comms array streams the message to the globe while it sends
    setTransmitting(true);
    try {
      const response = await fetch('/api/sendmail', {
        method: 'POST',
        body: JSON.stringify({
          firstName,
          lastName,
          email,
          message,
          elapsedMs: Math.round(performance.now() - shownAt.current),
          [honeypotField]: honeypotRef.current?.value ?? '',
        }),
        headers: { 'Content-Type': 'application/json' },
      });
      const rejected = await rejectedFields(response);
      setLoading(false);
      if (response.status === 200) onSuccess();
      else if (rejected) setErrors(rejected);
      else onFail(response);
    } catch {
      setLoading(false);
      onFail(new Response(null, { status: 0, statusText: 'Network Error' }));
    } finally {
      setTransmitting(false);
    }
  };

  return (
    <Formik
      validationSchema={formSchema}
      onSubmit={handleSubmit}
      validateOnBlur
      validateOnChange={false}
      initialValues={{
        firstName: '',
        lastName: '',
        email: '',
        message: '',
      }}
    >
      {({
        handleSubmit: formikSubmit,
        handleChange,
        handleBlur,
        values,
        errors,
        touched,
        submitCount,
      }) => {
        const showError = (field: keyof typeof errors) => touched[field] && errors[field];
        const errorCount = Object.keys(errors).length;
        const errorSummary =
          submitCount > 0 && errorCount > 0
            ? `${errorCount} error${errorCount > 1 ? 's' : ''}: ${Object.values(errors).join('. ')}`
            : '';

        return (
          <form noValidate onSubmit={formikSubmit} className="contact-form" aria-busy={loading}>
            <FocusFirstError />
            <div aria-live="assertive" aria-atomic="true" className="sr-only">
              {errorSummary}
            </div>
            {/* Honeypot: hidden from people and assistive tech, irresistible to bots */}
            <div className="contact-form__trap" aria-hidden="true">
              <label htmlFor="formCompany">Company</label>
              <input
                ref={honeypotRef}
                type="text"
                id="formCompany"
                name={honeypotField}
                tabIndex={-1}
                autoComplete="off"
                defaultValue=""
              />
            </div>
            <div className="contact-form__row">
              <div className="contact-form__field">
                <label htmlFor="formFirstName" className="contact-form__label">
                  First name <span aria-hidden="true">*</span>
                </label>
                <input
                  type="text"
                  id="formFirstName"
                  className={`contact-form__input${showError('firstName') ? ' contact-form__input--invalid' : ''}`}
                  placeholder="Ada"
                  name="firstName"
                  value={values.firstName}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  autoComplete="given-name"
                  aria-required="true"
                  aria-invalid={!!showError('firstName')}
                  aria-describedby={showError('firstName') ? 'formFirstName-error' : undefined}
                />
                {showError('firstName') && (
                  <span id="formFirstName-error" className="contact-form__error" role="alert">
                    {errors.firstName}
                  </span>
                )}
              </div>
              <div className="contact-form__field">
                <label htmlFor="formLastName" className="contact-form__label">
                  Last name <span aria-hidden="true">*</span>
                </label>
                <input
                  type="text"
                  id="formLastName"
                  className={`contact-form__input${showError('lastName') ? ' contact-form__input--invalid' : ''}`}
                  placeholder="Lovelace"
                  name="lastName"
                  value={values.lastName}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  autoComplete="family-name"
                  aria-required="true"
                  aria-invalid={!!showError('lastName')}
                  aria-describedby={showError('lastName') ? 'formLastName-error' : undefined}
                />
                {showError('lastName') && (
                  <span id="formLastName-error" className="contact-form__error" role="alert">
                    {errors.lastName}
                  </span>
                )}
              </div>
            </div>

            <div className="contact-form__field">
              <label htmlFor="formEmail" className="contact-form__label">
                Email address <span aria-hidden="true">*</span>
              </label>
              <input
                type="email"
                id="formEmail"
                className={`contact-form__input${showError('email') ? ' contact-form__input--invalid' : ''}`}
                placeholder="you@company.com"
                name="email"
                value={values.email}
                onChange={handleChange}
                onBlur={handleBlur}
                autoComplete="email"
                aria-required="true"
                aria-invalid={!!showError('email')}
                aria-describedby={showError('email') ? 'formEmail-error' : undefined}
              />
              {showError('email') && (
                <span id="formEmail-error" className="contact-form__error" role="alert">
                  {errors.email}
                </span>
              )}
            </div>

            <div className="contact-form__field">
              <label htmlFor="formMessage" className="contact-form__label">
                Message <span aria-hidden="true">*</span>
              </label>
              <textarea
                id="formMessage"
                className={`contact-form__input contact-form__textarea${showError('message') ? ' contact-form__input--invalid' : ''}`}
                rows={5}
                placeholder="Tell me about the project, the team and the timeline…"
                name="message"
                value={values.message}
                onChange={handleChange}
                onBlur={handleBlur}
                maxLength={maxMessageLength}
                aria-required="true"
                aria-invalid={!!showError('message')}
                aria-describedby={`formMessage-counter${showError('message') ? ' formMessage-error' : ''}`}
              />
              <div className="contact-form__field-footer">
                {showError('message') ? (
                  <span id="formMessage-error" className="contact-form__error" role="alert">
                    {errors.message}
                  </span>
                ) : (
                  <span />
                )}
                <span
                  id="formMessage-counter"
                  className={`contact-form__counter${values.message.length > maxMessageLength * 0.9 ? ' contact-form__counter--warn' : ''}`}
                  aria-live="polite"
                >
                  {values.message.length}/{maxMessageLength}
                </span>
              </div>
            </div>

            <button type="submit" disabled={loading} className="contact-form__submit">
              {loading ? (
                <>
                  <span className="contact-form__spinner" aria-hidden="true" />
                  <span>{submitting.text}</span>
                </>
              ) : (
                <>
                  <span>{send.text}</span>
                  <Icon icon={send.icon} className="contact-form__submit-icon" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        );
      }}
    </Formik>
  );
};

export default ContactForm;
