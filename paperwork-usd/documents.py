"""Content of the international (USD) paperwork pack.

Written for a service provider (e.g. an India-based studio) working with
business clients in the US, UK and EU. Plain English, no GST/PAN fields.
NOT legal advice: see REVIEW.md for the clauses a lawyer must check.
"""

from __future__ import annotations

from pdfkit import (Brand, Doc, area, checks, clauses, fields, paragraph, section, signatures, table,
                    totals)

PARTY_ROWS = lambda p, who: [  # noqa: E731
    [(f"{p}_name", f"{who}: full legal name", 2), (f"{p}_entity", "Entity type and place of registration (e.g. Delaware LLC, UK Ltd)", 2)],
    [(f"{p}_addr", "Registered / business address", 3), (f"{p}_regno", "Company / tax no. (EIN, VAT, Companies House; optional)", 2)],
    [(f"{p}_sig", "Authorised signatory"), (f"{p}_desig", "Title"), (f"{p}_email", "Email for notices"), (f"{p}_phone", "Phone")],
]


def quotation(brand: Brand) -> Doc:
    provider = brand.provider_label or "the Provider"
    return Doc(
        filename="01_Quotation_USD.pdf",
        title="Quotation",
        subtitle="Estimate of services and fees in US dollars",
        number_label="Quotation no.",
        blocks=[
            fields([[("qdate", "Quotation date"), ("valid", "Valid until"), ("ptitle", "Project title", 2), ("prep", "Prepared by")]]),
            section("From (service provider)"),
            fields([
                [("sp_name", "Legal / trading name", 2), ("sp_country", "Country"), ("sp_taxid", "Tax / company no. (optional)")],
                [("sp_addr", "Business address", 3), ("sp_email", "Email", 2), ("sp_phone", "Phone / WhatsApp", 1.4)],
            ]),
            section("To (client)"),
            fields([
                [("cl_name", "Client legal name", 2), ("cl_country", "Country"), ("cl_taxid", "VAT / tax ID (EU & UK clients)")],
                [("cl_addr", "Billing address", 3), ("cl_contact", "Contact person", 1.4), ("cl_email", "Email", 1.6)],
                [("ref", "Enquiry / reference", 2), ("cl_tz", "Client time zone"), ("cl_phone", "Phone")],
            ]),
            section("Services and fees (USD)"),
            table("q_", [("#", "No.", 0.4), ("desc", "Description of services", 5), ("qty", "Qty / hours", 1),
                         ("rate", "Rate (USD)", 1.2), ("amt", "Amount (USD)", 1.3)], rows=6),
            totals([("q_sub", "Sub-total (USD)"), ("q_disc", "Less: discount"),
                    ("q_tax", "Sales tax / VAT (if any)"), ("q_total", "TOTAL (USD)")]),
            section("Key terms"),
            paragraph(
                "Prices are in US dollars (USD). Bank, card and currency-conversion fees charged by the client's bank are paid by the "
                "client; the provider's own receiving fees are paid by the provider. Prices exclude any sales tax, VAT or withholding tax. "
                "For EU and UK business clients, VAT is normally accounted for by the client under the reverse-charge rules. "
                "This quotation is valid until the date shown. Work starts after the Service Agreement and Statement of Work are "
                "signed and the advance is received. Third-party costs (domains, hosting, licences, API usage, app-store fees) are extra "
                "at cost and are agreed in advance."
            ),
            section("Scope summary"),
            area("scope", "Brief description of the work and deliverables", 60),
            section("Payment schedule"),
            table("pay_", [("#", "No.", 0.4), ("ms", "Milestone", 3), ("stage", "Due on / stage", 3),
                           ("pct", "% of total", 1), ("mamt", "Amount (USD)", 1.4)], rows=4),
            fields([[("start", "Estimated start date"), ("deliver", "Estimated delivery"),
                     ("revs", "Revision rounds included"), ("support", "Free support after delivery (days)")],
                    [("paymethod", "Accepted payment methods (e.g. Wise, Payoneer, Stripe link, bank wire)", 3), ("payterms", "Invoice terms (e.g. Net 15)")]]),
            area("assume", "Assumptions and exclusions", 46),
            area("notes", "Special conditions / notes", 34),
            section("Client acceptance"),
            paragraph(
                "By signing below, the client accepts this quotation and agrees to proceed on the terms stated here and in the "
                f"Service Agreement and Statement of Work to be signed with {provider} before work starts. Electronic signatures are accepted."
            ),
            signatures([("s0", "For the client"), ("s1", f"For {provider}")]),
        ],
    )


def invoice(brand: Brand) -> Doc:
    provider = brand.provider_label or "the Provider"
    return Doc(
        filename="02_Invoice_USD.pdf",
        title="Invoice",
        subtitle="Commercial invoice for services, payable in US dollars",
        number_label="Invoice no.",
        blocks=[
            fields([[("invdate", "Invoice date"), ("duedate", "Due date"), ("payterms", "Payment terms (e.g. Net 15)"),
                     ("po", "Client PO / reference"), ("qref", "Quotation / SOW no.")]]),
            section("From (service provider)"),
            fields([
                [("sp_name", "Legal / trading name", 2), ("sp_country", "Country"), ("sp_taxid", "Tax / company no. (optional)")],
                [("sp_addr", "Business address", 3), ("sp_email", "Email", 2), ("sp_phone", "Phone", 1.2)],
            ]),
            section("Bill to (client)"),
            fields([
                [("cl_name", "Client legal name", 2), ("cl_country", "Country"), ("cl_taxid", "Client VAT / tax ID (EU & UK)")],
                [("cl_addr", "Billing address", 3), ("cl_contact", "Accounts contact", 1.4), ("cl_email", "Accounts email", 1.6)],
            ]),
            section("Services (USD)"),
            table("i_", [("#", "No.", 0.4), ("desc", "Description of services / milestone", 5), ("qty", "Qty / hours", 1),
                         ("rate", "Rate (USD)", 1.2), ("amt", "Amount (USD)", 1.3)], rows=4),
            totals([("i_sub", "Sub-total (USD)"), ("i_disc", "Less: discount / advance applied"),
                    ("i_tax", "Sales tax / VAT (if any)"), ("i_total", "TOTAL DUE (USD)")]),
            fields([[("taxnote", "Tax note (e.g. 'Reverse charge: the customer accounts for VAT', or 'No US sales tax charged on these services')", 1)]]),
            section("How to pay"),
            fields([
                [("bk_holder", "Account holder name", 2), ("bk_bank", "Bank / provider (e.g. Wise)", 1.5), ("bk_ref", "Payment reference", 1)],
                [("bk_acc", "Account no. / IBAN", 1.6), ("bk_routing", "ACH routing / sort code", 1), ("bk_swift", "SWIFT / BIC", 0.8), ("bk_link", "Online payment link (optional)", 1.6)],
            ]),
            area("notes", "Notes (e.g. milestone, late-payment terms, thank-you)", 30),
            paragraph(
                "Please pay the total in USD by the due date and quote the payment reference. The client pays its own bank and transfer "
                "fees. Late payments are subject to the late-payment terms in the Service Agreement. Questions about this invoice: reply "
                f"to the email above within 7 days of receipt. Issued by {provider}.", size=8),
        ],
    )


def nda(brand: Brand) -> Doc:
    provider = brand.provider_label or "the Provider"
    return Doc(
        filename="03_Mutual_NDA_USD.pdf",
        title="Mutual Non-Disclosure Agreement",
        subtitle="For discussions with US, UK and EU business clients",
        number_label="Agreement ref.",
        blocks=[
            fields([[("effdate", "Effective date"), ("years", "Confidentiality period (years)"),
                     ("law", "Governing law (e.g. England and Wales; State of Delaware)", 2), ("venue", "Courts / venue", 1.4)]]),
            section(f"Party A: {provider}"),
            fields(PARTY_ROWS("a", "Party A")),
            section("Party B: client"),
            fields(PARTY_ROWS("b", "Party B")),
            area("purpose", "Purpose (the project or discussion for which information is shared)", 34),
            paragraph(
                'This Mutual Non-Disclosure Agreement (the "Agreement") is made on the Effective Date between Party A and Party B '
                '(each a "Party"). Each Party may share Confidential Information with the other for the Purpose and agrees as follows.'),
            clauses([
                ("Confidential Information",
                 '"Confidential Information" means non-public information disclosed by or for a Party (the "Discloser") to the other '
                 '(the "Recipient") for the Purpose, in any form, that is marked confidential or that a reasonable person would understand '
                 "to be confidential, including business plans, pricing, customer data, designs, source code, models, data sets, "
                 "credentials and the terms of any proposal."),
                ("Exclusions",
                 "Confidential Information does not include information the Recipient can show (a) is or becomes public without its "
                 "breach; (b) it already knew without a duty of confidence; (c) it received lawfully from a third party without a duty of "
                 "confidence; or (d) it developed independently without using the Discloser's information."),
                ("Recipient's obligations",
                 "The Recipient will (a) use the Confidential Information only for the Purpose; (b) protect it with at least reasonable "
                 "care; (c) share it only with its employees, contractors and professional advisers who need it for the Purpose and are "
                 "bound by confidentiality duties at least as protective as this Agreement; and (d) tell the Discloser promptly of any "
                 "unauthorised use or disclosure. The Recipient is responsible for those people's compliance."),
                ("Legally required disclosure",
                 "If the law, a court or a regulator requires disclosure, the Recipient may disclose only what is required and will, "
                 "where lawful, give the Discloser prompt notice so it can seek protection."),
                ("Term",
                 "This Agreement covers information disclosed until either Party ends it by written notice. Confidentiality duties last "
                 "for the period stated above from the date of disclosure, and for trade secrets for as long as they remain trade secrets."),
                ("Return or deletion",
                 "On request or when the Purpose ends, the Recipient will return or securely delete the Confidential Information within "
                 "14 days and confirm in writing, except copies it must keep by law or that remain in routine backups, which stay confidential."),
                ("No licence or warranty",
                 "All Confidential Information remains the Discloser's property. No licence to any patent, copyright, trade mark or other "
                 'right is granted. Information is provided "as is".'),
                ("Personal data",
                 "The Parties will avoid sharing personal data under this Agreement unless needed for the Purpose. Where personal data is "
                 "shared, each Party will comply with applicable data protection law, including the EU GDPR, the UK GDPR and US state "
                 "privacy laws where they apply, and the Parties will sign a data processing agreement before any processing on the "
                 "other's behalf begins."),
                ("Remedies",
                 "A breach may cause harm that money alone cannot fix, so the Discloser may seek an injunction or similar relief in "
                 "addition to any other remedy."),
                ("Whistleblower notice (US)",
                 "Under the US Defend Trade Secrets Act (18 U.S.C. § 1833(b)), an individual is not liable for disclosing a trade secret "
                 "in confidence to a government official or an attorney solely to report or investigate a suspected violation of law, or "
                 "in a complaint or other document filed under seal in a lawsuit."),
                ("General",
                 "This Agreement is governed by the law stated above, and the courts stated above have exclusive jurisdiction. It is the "
                 "entire agreement on its subject and may be changed only in writing signed by both Parties. Neither Party must disclose "
                 "any information or enter into any further agreement. If any part is unenforceable, the rest continues. Neither Party "
                 "may assign it without consent. It may be signed in counterparts and by electronic signature."),
            ]),
            signatures([("s0", "Party A"), ("s1", "Party B")]),
        ],
    )


def service_agreement(brand: Brand) -> Doc:
    provider = brand.provider_label or "the Provider"
    return Doc(
        filename="04_Service_Agreement_USD.pdf",
        title="Service Agreement",
        subtitle="Terms for design, software, AI and data services for international clients",
        number_label="Agreement ref.",
        blocks=[
            fields([[("agdate", "Agreement date"), ("proj", "Project name", 2), ("qno", "Quotation no."), ("sow", "SOW no.")]]),
            section(f"Service provider ({provider})"),
            fields(PARTY_ROWS("a", "Provider")),
            section("Client"),
            fields(PARTY_ROWS("b", "Client")),
            section("Key terms (complete before signing)"),
            fields([
                [("paydays", "Invoices due within (days)"), ("lateint", "Late interest (% per month)"), ("revs", "Revision rounds per milestone"), ("supdays", "Free support (days)")],
                [("notice", "Termination notice (days)"), ("cap", "Liability cap in USD (blank = 12 mo. fees)"), ("nonsol", "Non-solicit (months)"), ("nda", "Separate NDA signed? (Y/N)")],
                [("law", "Governing law (e.g. England and Wales; State of New York)", 2), ("forum", "Disputes: courts or arbitration body and seat", 2)],
            ]),
            paragraph(
                'This Service Agreement (the "Agreement") is made on the Agreement Date between the Provider and the Client named above. '
                "The Provider is an independent business that delivers services through its own team and vetted contractors."),
            clauses([
                ("Contract documents",
                 '"Services" are the work in each Statement of Work ("SOW"). "Deliverables" are the results of the Services. "Fees" are '
                 'the amounts in the SOW or accepted Quotation. "Background IP" means tools, code libraries, templates, models, prompts, '
                 "know-how and materials the Provider owned or licensed before or apart from the project. This Agreement, each SOW and the "
                 "accepted Quotation form one contract; if they conflict, this Agreement prevails unless a SOW expressly overrides a clause."),
                ("Services",
                 "The Provider will perform the Services with reasonable skill and care, in line with good industry practice, using "
                 "suitably qualified people. The Provider decides how the work is done and may use contractors bound by confidentiality "
                 "and IP terms at least as protective as this Agreement, while staying responsible for their work."),
                ("Client responsibilities",
                 "The Client will provide content, access, decisions and feedback on time (within 3 business days unless the SOW says "
                 "otherwise), name one authorised contact, and make sure it has the rights to all materials it supplies. Client delays "
                 "extend the timeline by an equal period. Credentials are shared only through a password manager or other secure method."),
                ("Fees, invoices and taxes",
                 "The Client will pay the Fees in USD on the schedule in the SOW. Invoices are due within the days stated in the Key terms. "
                 "Each party pays its own bank charges. Fees exclude sales tax, VAT, GST and similar taxes; where the reverse-charge "
                 "mechanism applies, the Client accounts for VAT. If the law requires the Client to withhold tax from a payment, the Client "
                 "will tell the Provider in advance, withhold only the legally required amount, and give official proof of payment so the "
                 "Provider can claim any available treaty relief or credit.\n"
                 "Overdue amounts carry interest at the rate in the Key terms, or the maximum rate allowed by law if lower; where a "
                 "statutory late-payment regime applies, the Provider keeps its statutory rights. The Provider may pause work while an "
                 "invoice is more than 14 days overdue after written notice. Third-party costs are paid by the Client at cost when "
                 "pre-approved in writing."),
                ("Timeline and change control",
                 "Dates in the SOW are estimates that start when the advance, signed documents and required inputs are received. Either "
                 "party may request a change in writing. The Provider will state the effect on fees, timeline and scope within 3 business "
                 "days, and a change takes effect only when both parties approve it in writing (email is enough). Extra revisions beyond "
                 "the number in the Key terms are charged at the agreed hourly rate."),
                ("Delivery and acceptance",
                 "The Client will review each Deliverable against the acceptance criteria in the SOW and accept it, or give specific "
                 "written reasons for rejection, within 7 days. If the Client does neither, or uses the Deliverable in live operation, it "
                 "is treated as accepted. Minor defects that do not stop use do not prevent acceptance and are fixed under the support clause."),
                ("Intellectual property",
                 "When the Fees for a Deliverable are paid in full, the Provider assigns to the Client all intellectual property rights "
                 "in the Deliverables created specifically for the Client, worldwide, and will sign any document reasonably needed to "
                 "record this. To the extent the law allows, the Provider waives, and will procure that its personnel waive, moral rights "
                 "in those Deliverables. Until full payment, the Client may use the Deliverables only for review and testing.\n"
                 "The Provider keeps all rights in its Background IP and grants the Client a non-exclusive, perpetual, worldwide, "
                 "royalty-free licence to use, modify and run it as part of the Deliverables. Open-source and third-party components stay "
                 "under their own licences, which the Provider will list on request. The Client keeps all rights in its own materials and "
                 "data. Unless the Client objects in writing, the Provider may name the Client and show non-confidential work in its portfolio."),
                ("AI tools",
                 "The Provider may use AI tools to help produce Deliverables. It will not put the Client's confidential information or "
                 "personal data into AI services that train on customer inputs, and will review AI-assisted output with the same care as "
                 "its other work. The Client accepts that IP protection for purely machine-generated material may be limited under some laws."),
                ("Confidentiality",
                 "Each party will keep the other's confidential information secret and use it only for this Agreement, on the terms of "
                 "the Mutual NDA if one is signed, and otherwise on the terms of this clause, for 3 years after the Agreement ends (and for "
                 "trade secrets, for as long as they remain secret). Public, already-known, independently developed and legally required "
                 "information is excluded."),
                ("Data protection",
                 "If the Provider processes personal data on the Client's behalf, the Client is the controller and the Provider the "
                 "processor, and the parties will sign a data processing agreement (including, where personal data from the EU or UK is "
                 "accessed from outside those areas, the approved standard contractual clauses or UK addendum) before processing starts. "
                 "The Provider will process the data only on documented instructions, keep appropriate security, tell the Client without "
                 "undue delay of any personal data breach it becomes aware of, and delete or return the data at the end of the Services."),
                ("Warranties",
                 "The Provider warrants that it will perform the Services with reasonable skill and care and that, to its knowledge, the "
                 "Deliverables it creates will not infringe third-party rights. The Client warrants that it may use the materials it supplies "
                 "and that its use of the Deliverables will comply with law. The Provider does not guarantee business results such as "
                 "rankings, traffic, sales, model accuracy, app-store approval or the uptime of third-party services. Other warranties are "
                 "excluded to the extent the law allows."),
                ("Support",
                 "For the days stated in the Key terms after acceptance, the Provider will fix defects in the agreed scope free of charge. "
                 "This excludes problems caused by others' changes, third-party updates, hosting, misuse or new requirements. Later support "
                 "is by a maintenance plan or at hourly rates."),
                ("Limitation of liability",
                 "Neither party is liable for indirect or consequential loss, or for loss of profit, revenue, data or goodwill. Each party's "
                 "total liability under this Agreement is limited to the cap in the Key terms or, if blank, the Fees paid and payable in the "
                 "12 months before the claim. These limits do not apply to the Client's duty to pay Fees, to breach of confidentiality, to "
                 "the indemnities below, or to liability that cannot be limited by law, such as for fraud or for death or personal injury "
                 "caused by negligence."),
                ("Indemnities",
                 "The Client will defend and indemnify the Provider against third-party claims that materials or instructions supplied by "
                 "the Client infringe rights or break the law. The Provider will defend and indemnify the Client against third-party claims "
                 "that original Deliverables created by the Provider infringe a copyright or misappropriate a trade secret. The indemnified "
                 "party must give prompt notice, reasonable help and control of the defence."),
                ("Independent contractor and non-solicitation",
                 "The Provider is an independent contractor and is responsible for its own taxes and its personnel's pay. Nothing makes "
                 "the Provider or its personnel employees, partners or agents of the Client. During the Agreement and for the non-solicit "
                 "period in the Key terms, neither party will directly hire the other's personnel who worked on the project without "
                 "written consent, except through general job advertisements."),
                ("Compliance",
                 "Each party will comply with anti-bribery, sanctions and export-control laws that apply to it. The Client will not use the "
                 "Deliverables in a way that breaches those laws."),
                ("Force majeure",
                 "Neither party is liable for delay caused by events beyond its reasonable control, such as natural disasters, epidemics, "
                 "war, government action, or failure of power, internet or major cloud platforms. The affected party will notify the other "
                 "promptly. Payment for work already done stays due."),
                ("Term and termination",
                 "Either party may end this Agreement or a SOW for convenience with the notice in the Key terms, or immediately by written "
                 "notice if the other commits a material breach not fixed within 15 days of notice, or becomes insolvent. On termination the "
                 "Client pays for work done to that date and for non-cancellable third-party costs; any unused advance is refunded within 14 "
                 "days after these amounts are set off; and completed work is handed over once paid for. Clauses on fees, IP, confidentiality, "
                 "data protection, liability, indemnities and disputes survive termination."),
                ("Disputes",
                 "The parties will first try to settle any dispute by good-faith discussion between senior contacts for 15 days. If it is "
                 "not settled, it will be decided by the courts or arbitration body stated in the Key terms, under the governing law stated "
                 "there. Either party may seek urgent interim relief from any competent court."),
                ("General",
                 "This Agreement, with each SOW, the accepted Quotation and any NDA, is the entire agreement on its subject. Changes must "
                 "be in writing and signed or accepted by email by authorised signatories. If any part is unenforceable, the rest continues. "
                 "Not enforcing a right is not a waiver. Neither party may assign this Agreement without consent, except to a successor of "
                 "its whole business. Notices go to the emails stated above. It may be signed in counterparts and by electronic signature."),
            ]),
            signatures([("s0", f"For {provider}"), ("s1", "For the client")]),
        ],
    )


def sow(brand: Brand) -> Doc:
    return Doc(
        filename="05_Statement_of_Work_USD.pdf",
        title="Statement of Work",
        subtitle="Scope, deliverables, schedule and fees in USD (part of the Service Agreement)",
        number_label="SOW no.",
        blocks=[
            fields([
                [("sowdate", "SOW date"), ("agref", "Service Agreement ref."), ("qno", "Quotation no."), ("proj", "Project name", 1.6)],
                [("sp", "Provider", 2), ("cl", "Client", 2)],
                [("lead", "Provider project lead"), ("ccontact", "Client contact / approver"), ("tz", "Working-hours overlap (e.g. 9-11am ET)")],
            ]),
            section("1. Project overview and objectives"),
            area("overview", "The business goal, the users it serves and what success looks like", 56),
            section("2. Deliverables"),
            table("del_", [("#", "No.", 0.4), ("item", "Deliverable / service", 4.6), ("qty", "Details / quantity", 2.6),
                           ("date", "Target date", 1.4)], rows=8),
            section("3. Technology, platforms and integrations"),
            area("tech", "Frameworks, hosting, third-party services, APIs and AI models; who owns each account", 42),
            section("4. Milestones and payment (USD)"),
            table("pm_", [("#", "No.", 0.4), ("ms", "Milestone", 3), ("dt", "Target date", 1.3), ("pct", "% of fees", 0.9),
                          ("amt", "Amount (USD)", 1.3), ("on", "Payable on", 2)], rows=5),
            fields([[("fees", "Total fees (USD)"), ("adv", "Advance (USD)"), ("tax", "Taxes (VAT reverse charge / none)"),
                     ("pterms", "Payment method and terms", 1.6)]]),
            section("5. Assumptions, exclusions and acceptance"),
            area("assume", "Assumptions (what we rely on from the client)", 40),
            area("excl", "Exclusions (what is NOT included)", 40),
            area("accept", "Acceptance criteria (how each deliverable is judged complete)", 46),
            section("6. Client inputs"),
            checks("in_", ["Text / content", "Logo and brand files", "Images / video", "Data / product files",
                           "Domain / hosting access", "API / payment accounts", "Named approver", "Other (see notes)"]),
            section("7. Working arrangements"),
            fields([[("revs", "Revision rounds per milestone"), ("supdays", "Free support (days)"),
                     ("chan", "Communication channel"), ("upd", "Progress updates (e.g. weekly Friday)")]]),
            area("other", "Other terms specific to this project", 34),
            paragraph("This SOW is governed by the Service Agreement referred to above. Work begins after this SOW is signed and the "
                      "advance is received.", size=8),
            signatures([("s0", "For the provider"), ("s1", "For the client")]),
        ],
    )


ALL = [quotation, invoice, nda, service_agreement, sow]
