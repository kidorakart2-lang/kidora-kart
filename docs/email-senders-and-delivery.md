# Ratnavya email senders and delivery

## Sender routing

Configure these sender addresses in the API production and staging environments:

| Email purpose | From address | Reply/contact address |
| --- | --- | --- |
| Account verification and password reset | `accounts@ratnavya.in` | `help@ratnavya.in` |
| Order, payment, shipping, refund and delivery messages | `order@ratnavya.in` | `help@ratnavya.in` |
| Admin composed email and support/contact notifications | `help@ratnavya.in` | `help@ratnavya.in` |

The API variables are `RESEND_FROM_ACCOUNTS`, `RESEND_FROM_ORDER`, `RESEND_FROM_HELP`, and `SUPPORT_EMAIL`. Set `RESEND_API_KEY` as a server-only secret. `RESEND_FROM_EMAIL` remains as a compatibility default; new sends use the purpose-specific variables. The admin email compose form sends as the help identity. Password reset and account verification templates are routed through accounts automatically.

## Provider setup and production behavior

Ratnavya uses Resend's HTTPS API for production delivery. Add and verify `ratnavya.in` in the Resend account, publish the DNS records Resend provides, and verify all three sender addresses before rollout. Set the API key and sender variables independently in staging and production. Do not put these credentials in frontend configuration or commit them to the repository.

Production does not fall back to Gmail SMTP. Previously, a failed request could block on a 30-second SMTP connection timeout; retries now return the Resend failure promptly and retain the provider error in the email record. Gmail SMTP remains an optional development fallback only. Confirm Resend domain verification and API key configuration in the deployment dashboard; repository changes cannot configure provider DNS or secrets.

## Email admin behavior

The mailbox list endpoint returns only the columns used by the table: recipient, subject, template, status, delivery status, provider, attempts and created time. Select **View** to fetch the full record, including sender, provider ID, error details and rendered HTML. Retries retain the sender stored on the original email; older rows without a sender use the template routing above.

After a partial compose failure, the compose sheet stays open so the message and recipients remain available. Failed deliveries appear in the Failed mailbox tab for inspection and retry. Email attempts and logs must not contain OTP values, provider credentials or unnecessary personal data.

## Staging verification before production

1. Configure verified sender identities and a staging Resend API key.
2. Send account verification/password reset messages to an authorized test inbox and verify `accounts@ratnavya.in` is the From identity.
3. Trigger an order confirmation and verify `order@ratnavya.in`; send an admin composed message and verify `help@ratnavya.in`.
4. Check reply-to behavior, inbox placement, Resend event delivery, failure details and retry sender preservation.
5. Confirm production has the same sender variables and a production API key. A real recipient test cannot be completed from the repository without those deployment credentials and provider verification.
