const fs=require('node:fs/promises');
const path=require('node:path');
const {PDFDocument, StandardFonts}=require('pdf-lib');
const {validateQuote}=require('./workflow.cjs');
async function quotePdf(input) {
 const q=validateQuote(input);
 const bytes=await fs.readFile(path.join(__dirname,'templates','01_Quotation.pdf'));
 const pdf=await PDFDocument.load(bytes); const form=pdf.getForm();
 const values={docno:q.quoteNumber,qdate:q.quoteDate || '',valid:q.validUntil || '',ptitle:q.projectName || q.description,sp_name:q.businessName,sp_email:q.businessEmail || '',sp_addr:q.businessAddress || '',sp_pan:q.businessPan || '',sp_gstin:q.businessGstin || '',cl_name:q.name,cl_email:q.email,cl_addr:q.address || '',cl_phone:q.phone || '',q_desc1:q.description,q_qty1:'1',q_rate1:String(q.total),q_amt1:String(q.total),q_sub:String(q.total),q_disc:'0',q_taxable:String(q.total),q_cgst:'0',q_sgst:'0',q_igst:'0',q_total:String(q.total),scope:q.description,pay_ms1:'Advance',pay_pct1:'50',pay_mamt1:String(q.advance)};
 for (const [key,value] of Object.entries(values)) { const field=form.getTextField(key); field.setText(String(value)); }
 form.updateFieldAppearances(await pdf.embedFont(StandardFonts.Helvetica));
 return Buffer.from(await pdf.save());
}
module.exports={quotePdf};

async function onboardingBriefPdf(input) {
 if (!input.name?.trim() || !input.email?.trim()) throw new Error('Client name and email are required');
 const bytes=await fs.readFile(path.join(__dirname,'templates','06_Client_Onboarding_Brief.pdf'));
 const pdf=await PDFDocument.load(bytes); const form=pdf.getForm();
 const values={cl_name:input.name,cl_email:input.email,cl_phone:input.phone || '',proj:input.service || ''};
 for(const [field,value] of Object.entries(values)) form.getTextField(field).setText(String(value));
 form.updateFieldAppearances(await pdf.embedFont(StandardFonts.Helvetica));
 return Buffer.from(await pdf.save());
}
module.exports.onboardingBriefPdf=onboardingBriefPdf;
