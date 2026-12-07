import React from 'react';
import { FileText, ArrowUpRight } from 'lucide-react';
const docs = [
 ['00','Services & pricing catalog','Alphacentauric_Catalog_2026_v2.pdf','Explore studio services and indicative pricing.'],
 ['01','Quotation','01_Quotation.pdf','Define services, fees and the payment schedule.'],
 ['02','Client onboarding brief','06_Client_Onboarding_Brief.pdf','Collect requirements before preparing the statement of work.'],
 ['03','Mutual NDA','03_Mutual_NDA.pdf','Agree confidentiality before sensitive information is shared.'],
 ['04','Service agreement','04_Service_Agreement.pdf','Set the contractual terms for the engagement.'],
 ['05','Statement of work','05_Statement_of_Work.pdf','Record deliverables, milestones and acceptance criteria.'],
 ['06','Payment receipt voucher','07_Payment_Receipt_Voucher.pdf','Record an advance or other payment received.'],
 ['07','Tax invoice','02_Tax_Invoice.pdf','Bill for milestones and final payments.'],
 ['08','Change request','08_Change_Request_Form.pdf','Agree scope, fee and timeline changes before work begins.'],
 ['09','Completion & acceptance','09_Project_Completion_and_Acceptance_Certificate.pdf','Record handover, acceptance and the support period.'],
 ['10','Associate agreement','10_Associate_Confidentiality_and_IP_Assignment.pdf','Agree confidentiality and IP terms before associates start.']
];
export default function Documents(){return <div className="documents"><div className="page-heading"><div><p className="eyebrow">STUDIO RESOURCES</p><h1>Document library</h1><p>Use your studio templates throughout the client journey.</p></div><a className="btn" href={`${import.meta.env.BASE_URL}templates/00_Read_Me_First_Guide.pdf`} target="_blank" rel="noreferrer">Read the guide <ArrowUpRight size={15}/></a></div><div className="doc-list">{docs.map(([n,title,file,desc])=><a key={n} href={`${import.meta.env.BASE_URL}templates/${file}`} target="_blank" rel="noreferrer" className="doc-row"><span className="doc-number">{n}</span><span className="doc-icon"><FileText size={19}/></span><span className="doc-copy"><strong>{title}</strong><small>{desc}</small></span><span className="doc-open">Open PDF <ArrowUpRight size={16}/></span></a>)}</div><p className="doc-foot">Templates open as PDFs. Save a separate copy for each client and complete the fields in a compatible PDF editor.</p></div>}
