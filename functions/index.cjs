const {onCall,onRequest,HttpsError}=require('firebase-functions/v2/https');
const {defineSecret}=require('firebase-functions/params');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const {OAuth2Client}=require('google-auth-library');
const {randomBytes,createHash,createCipheriv,createDecipheriv}=require('node:crypto');
initializeApp(); const db=getFirestore();
const CLIENT_ID=defineSecret('ALPHA_GOOGLE_CLIENT_ID');
const CLIENT_SECRET=defineSecret('ALPHA_GOOGLE_CLIENT_SECRET');
const ENCRYPTION_KEY=defineSecret('ALPHA_GOOGLE_TOKEN_KEY');
const ALPHA_UID='vWP5NpBlpxWTUC0EffQylsDcW0A2';
const EXPECTED_EMAIL='alphacentauric.ai@gmail.com';
const CALLBACK='https://us-central1-alphacentauric-tracker-2026.cloudfunctions.net/googleOauthCallback';
const SCOPES=['openid','email','https://www.googleapis.com/auth/gmail.send','https://www.googleapis.com/auth/calendar.events'];
const hash=s=>createHash('sha256').update(s).digest('hex');
function requireAlpha(request){if(request.auth?.uid!==ALPHA_UID) throw new HttpsError('permission-denied','Only the workspace owner can connect Google.');}
function key(){const k=Buffer.from(ENCRYPTION_KEY.value(),'base64');if(k.length!==32)throw new Error('Invalid token encryption key');return k;}
function encrypt(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);const ciphertext=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return {iv:iv.toString('base64'),ciphertext:ciphertext.toString('base64'),tag:cipher.getAuthTag().toString('base64')};}
function decrypt(box){const decipher=createDecipheriv('aes-256-gcm',key(),Buffer.from(box.iv,'base64'));decipher.setAuthTag(Buffer.from(box.tag,'base64'));return Buffer.concat([decipher.update(Buffer.from(box.ciphertext,'base64')),decipher.final()]).toString('utf8');}
function client(){return new OAuth2Client(CLIENT_ID.value(),CLIENT_SECRET.value(),CALLBACK);}
exports.startGoogleConnection=onCall({region:'us-central1',secrets:[CLIENT_ID,CLIENT_SECRET]},async request=>{
 requireAlpha(request); const state=randomBytes(32).toString('base64url'); const verifier=randomBytes(32).toString('base64url');
 await db.collection('_oauthStates').doc(hash(state)).create({uid:ALPHA_UID,verifier,expiresAt:Timestamp.fromMillis(Date.now()+10*60*1000)});
 const url=client().generateAuthUrl({access_type:'offline',prompt:'consent',scope:SCOPES,state,code_challenge_method:'S256',code_challenge:hashVerifier(verifier),login_hint:EXPECTED_EMAIL,include_granted_scopes:true});
 return {url};
});
function hashVerifier(v){return createHash('sha256').update(v).digest('base64url');}
exports.googleOauthCallback=onRequest({region:'us-central1',secrets:[CLIENT_ID,CLIENT_SECRET,ENCRYPTION_KEY]},async(req,res)=>{
 res.set('Cache-Control','no-store');res.set('Referrer-Policy','no-referrer');
 if(req.method!=='GET'||typeof req.query.state!=='string'||typeof req.query.code!=='string')return res.status(400).send('Authorization was not completed. Return to the tracker and try again.');
 const ref=db.collection('_oauthStates').doc(hash(req.query.state));
 try {
  const state=await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists||snap.data().expiresAt.toMillis()<Date.now())throw new Error('Invalid or expired state');tx.delete(ref);return snap.data();});
  const oauth=client();const {tokens}=await oauth.getToken({code:req.query.code,codeVerifier:state.verifier});
  if(!tokens.refresh_token || !tokens.id_token) throw new Error('Missing required tokens');
  const ticket=await oauth.verifyIdToken({idToken:tokens.id_token,audience:CLIENT_ID.value()});const identity=ticket.getPayload();
  if(!identity?.email_verified||identity.email?.toLowerCase()!==EXPECTED_EMAIL)throw new Error('Unexpected Google account');
  const granted=new Set((tokens.scope||'').split(' '));if(!SCOPES.slice(2).every(s=>granted.has(s)))throw new Error('Required permissions not granted');
  await db.collection('_privateGoogleConnections').doc(ALPHA_UID).set({email:EXPECTED_EMAIL,token:encrypt(tokens.refresh_token),scopes:[...granted],connectedAt:Timestamp.now()});
  return res.status(200).send('Google account connected. You may close this tab and return to the tracker.');
 } catch(e){console.error('Google authorization failed',e.message);return res.status(400).send('Google authorization could not be completed. Return to the tracker and try again with the Alphacentauric account.');}
});
exports.googleConnectionStatus=onCall({region:'us-central1'},async request=>{requireAlpha(request);const snap=await db.collection('_privateGoogleConnections').doc(ALPHA_UID).get();return {connected:snap.exists,email:snap.exists?snap.data().email:null};});
exports.disconnectGoogleConnection=onCall({region:'us-central1',secrets:[CLIENT_ID,CLIENT_SECRET,ENCRYPTION_KEY]},async request=>{requireAlpha(request);const ref=db.collection('_privateGoogleConnections').doc(ALPHA_UID);const snap=await ref.get();if(snap.exists){const token=decrypt(snap.data().token);await client().revokeToken(token);await ref.delete();}return {connected:false};});

// A stable id per lead prevents a second greeting when a client retries a request.
// A failed or interrupted Gmail call is deliberately not retried automatically:
// Gmail may have accepted the message even when its response was lost.
exports.sendLeadGreeting=onCall({region:'us-central1',secrets:[CLIENT_ID,CLIENT_SECRET,ENCRYPTION_KEY]},async request=>{
 requireAlpha(request);
 const {leadId,name,email}=request.data || {};
 if(typeof leadId!=='string'||!/^[-\w]{1,100}$/.test(leadId)||typeof name!=='string'||!name.trim()||name.length>200||typeof email!=='string'||! /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(email))throw new HttpsError('invalid-argument','A lead name and valid email are required.');
 if(/demo/i.test(name)||/example\.(com|org|net)$/i.test(email))throw new HttpsError('failed-precondition','Demo leads cannot receive automated email.');
 const connection=await db.collection('_privateGoogleConnections').doc(ALPHA_UID).get();
 if(!connection.exists)throw new HttpsError('failed-precondition','Connect the Alphacentauric Google account in Settings first.');
 const ref=db.collection('_mailEvents').doc(hash('lead_created:'+leadId));
 const outcome=await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(snap.exists)return snap.data().status;tx.create(ref,{leadId,type:'lead_created',status:'sending',createdAt:Timestamp.now()});return 'new';});
 if(outcome==='sent')return {status:'sent',alreadySent:true};
 if(outcome!=='new')throw new HttpsError('failed-precondition','Delivery is unresolved. Check Gmail sent mail before taking further action.');
 try{
  const oauth=client();oauth.setCredentials({refresh_token:decrypt(connection.data().token)});
  const {google}=require('googleapis');const {template}=require('./workflow.cjs');const {buildMessage}=require('./mail.cjs');
  const message=template('lead_created',{name:name.trim()});
  const raw=buildMessage({to:email,subject:message.subject,body:message.body});
  const result=await google.gmail({version:'v1',auth:oauth}).users.messages.send({userId:'me',requestBody:{raw}});
  await ref.update({status:'sent',sentAt:Timestamp.now(),messageId:result.data.id || null});
  return {status:'sent',alreadySent:false};
 }catch(err){if(err instanceof HttpsError)throw err;console.error('Lead greeting delivery unresolved',err.message);await ref.update({status:'unknown'}).catch(()=>{});throw new HttpsError('unknown','Delivery could not be confirmed. Check Gmail sent mail before retrying.');}
});

exports.sendOnboardingBrief=onCall({region:'us-central1',secrets:[CLIENT_ID,CLIENT_SECRET,ENCRYPTION_KEY]},async request=>{
 requireAlpha(request);
 const {leadId,name,email,phone,service}=request.data || {};
 if(typeof leadId!=='string'||!/^[-\w]{1,100}$/.test(leadId)||typeof name!=='string'||!name.trim()||name.length>200||typeof email!=='string'||! /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(email))throw new HttpsError('invalid-argument','A lead name and valid email are required.');
 if(/demo/i.test(name)||/example\.(com|org|net)$/i.test(email))throw new HttpsError('failed-precondition','Demo leads cannot receive automated email.');
 if((phone && (typeof phone!=='string'||phone.length>100))||(service && (typeof service!=='string'||service.length>200)))throw new HttpsError('invalid-argument','Invalid client details.');
 const connection=await db.collection('_privateGoogleConnections').doc(ALPHA_UID).get();
 if(!connection.exists)throw new HttpsError('failed-precondition','Connect the Alphacentauric Google account in Settings first.');
 const {onboardingBriefPdf}=require('./documents.cjs');let pdf;
 try{pdf=await onboardingBriefPdf({name:name.trim(),email,phone,service});}catch(e){console.error('Brief preparation failed',e.message);throw new HttpsError('internal','Could not prepare the onboarding brief.');}
 const ref=db.collection('_mailEvents').doc(hash('brief_requested:'+leadId));
 const outcome=await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(snap.exists)return snap.data().status;tx.create(ref,{leadId,type:'brief_requested',status:'sending',createdAt:Timestamp.now()});return 'new';});
 if(outcome==='sent')return {status:'sent',alreadySent:true};
 if(outcome!=='new')throw new HttpsError('failed-precondition','Delivery is unresolved. Check Gmail sent mail before taking further action.');
 try{
  const oauth=client();oauth.setCredentials({refresh_token:decrypt(connection.data().token)});
  const {google}=require('googleapis');const {template}=require('./workflow.cjs');const {buildMessage}=require('./mail.cjs');
  const message=template('brief_requested',{name:name.trim()});
  const raw=buildMessage({to:email,subject:message.subject,body:message.body,attachments:[{name:'Onboarding-Brief.pdf',bytes:pdf}]});
  const result=await google.gmail({version:'v1',auth:oauth}).users.messages.send({userId:'me',requestBody:{raw}});
  await ref.update({status:'sent',sentAt:Timestamp.now(),messageId:result.data.id || null});
  return {status:'sent',alreadySent:false};
 }catch(err){console.error('Brief delivery unresolved',err.message);await ref.update({status:'unknown'}).catch(()=>{});throw new HttpsError('unknown','Delivery could not be confirmed. Check Gmail sent mail before retrying.');}
});

exports.sendQuotation=onCall({region:'us-central1',secrets:[CLIENT_ID,CLIENT_SECRET,ENCRYPTION_KEY]},async request=>{
 requireAlpha(request);
 const {leadId,...details}=request.data||{};
 if(typeof leadId!=='string'||!/^[-\w]{1,100}$/.test(leadId))throw new HttpsError('invalid-argument','Invalid lead.');
 const {validateQuote}=require('./workflow.cjs');let quote;
 try{quote=validateQuote(details);}catch(e){throw new HttpsError('invalid-argument',e.message);}
 if(/demo/i.test(quote.name)||/example\.(com|org|net)$/i.test(quote.email))throw new HttpsError('failed-precondition','Demo leads cannot receive automated email.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(quote.dueDate||'')||!/^\d{4}-\d{2}-\d{2}$/.test(quote.validUntil||''))throw new HttpsError('invalid-argument','A payment due date and quotation expiry date are required.');
 const connection=await db.collection('_privateGoogleConnections').doc(ALPHA_UID).get();if(!connection.exists)throw new HttpsError('failed-precondition','Connect the Alphacentauric Google account in Settings first.');
 let pdf;try{pdf=await require('./documents.cjs').quotePdf(quote);}catch(e){console.error('Quote PDF failed',e.message);throw new HttpsError('invalid-argument','Could not generate the quotation from the supplied details.');}
 const ref=db.collection('_mailEvents').doc(hash(`quote_sent:${leadId}:${quote.quoteNumber}`));
 const outcome=await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(snap.exists)return snap.data().status;tx.create(ref,{leadId,type:'quote_sent',quoteNumber:quote.quoteNumber,status:'sending',createdAt:Timestamp.now()});return 'new';});
 if(outcome==='sent')return {status:'sent',alreadySent:true};if(outcome!=='new')throw new HttpsError('failed-precondition','Delivery is unresolved. Check Gmail sent mail before taking further action.');
 try{const oauth=client();oauth.setCredentials({refresh_token:decrypt(connection.data().token)});const {google}=require('googleapis');const msg=require('./workflow.cjs').template('quote_sent',quote);const raw=require('./mail.cjs').buildMessage({to:quote.email,subject:msg.subject,body:msg.body,attachments:[{name:'Quotation.pdf',bytes:pdf}]});const result=await google.gmail({version:'v1',auth:oauth}).users.messages.send({userId:'me',requestBody:{raw}});await ref.update({status:'sent',sentAt:Timestamp.now(),messageId:result.data.id||null});return {status:'sent',alreadySent:false};}catch(e){console.error('Quotation delivery unresolved',e.message);await ref.update({status:'unknown'}).catch(()=>{});throw new HttpsError('unknown','Delivery could not be confirmed. Check Gmail sent mail before retrying.');}
});

exports.bookClientMeeting=onCall({region:'us-central1',secrets:[CLIENT_ID,CLIENT_SECRET,ENCRYPTION_KEY]},async request=>{
 requireAlpha(request);
 const {leadId,name,email,start,end,requestId}=request.data||{};
 if(typeof leadId!=='string'||!/^[-\w]{1,100}$/.test(leadId)||typeof requestId!=='string'||!/^[-\w]{8,100}$/.test(requestId)||typeof name!=='string'||!name.trim()||name.length>200||typeof email!=='string'||! /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(email))throw new HttpsError('invalid-argument','A valid client, email and booking ID are required.');
 if(/demo/i.test(name)||/example\.(com|org|net)$/i.test(email))throw new HttpsError('failed-precondition','Demo leads cannot receive meeting invitations.');
 const startAt=new Date(start),endAt=new Date(end);if(!Number.isFinite(startAt.getTime())||!Number.isFinite(endAt.getTime())||startAt<=new Date()||endAt<=startAt||endAt-startAt>8*3600000)throw new HttpsError('invalid-argument','Choose a future meeting of up to eight hours.');
 const conn=await db.collection('_privateGoogleConnections').doc(ALPHA_UID).get();if(!conn.exists)throw new HttpsError('failed-precondition','Connect Google in Settings.');
 const ref=db.collection('_meetingEvents').doc(hash(requestId));
 const outcome=await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(snap.exists)return snap.data();tx.create(ref,{leadId,status:'creating',createdAt:Timestamp.now()});return {status:'new'};});
 if(outcome.status==='created')return {status:'created',eventUrl:outcome.eventUrl,meetUrl:outcome.meetUrl||null};
 if(outcome.status!=='new')throw new HttpsError('failed-precondition','Booking could not be confirmed. Check Google Calendar before retrying.');
 try{const oauth=client();oauth.setCredentials({refresh_token:decrypt(conn.data().token)});const {google}=require('googleapis');const event=await google.calendar({version:'v3',auth:oauth}).events.insert({calendarId:'primary',conferenceDataVersion:1,sendUpdates:'all',requestBody:{summary:`Project discovery — ${name.trim()}`,start:{dateTime:startAt.toISOString()},end:{dateTime:endAt.toISOString()},attendees:[{email}],conferenceData:{createRequest:{requestId,conferenceSolutionKey:{type:'hangoutsMeet'}}}}});const result={status:'created',eventUrl:event.data.htmlLink||null,meetUrl:event.data.hangoutLink||null};await ref.update({...result,eventId:event.data.id||null});return result;}catch(e){console.error('Meeting booking unresolved',e.message);await ref.update({status:'unknown'}).catch(()=>{});throw new HttpsError('unknown','Booking could not be confirmed. Check Google Calendar before retrying.');}
});

// Client-journey automation (E1-E31): approval sending, 15-minute scheduler and website intake.
Object.assign(exports, require('./journeyServer.cjs').makeJourney({
 db, ALPHA_UID, client, decrypt, CLIENT_ID, CLIENT_SECRET, ENCRYPTION_KEY,
 legacyKeys: { E1: ['lead_created'], E7: ['brief_requested'] },
}));

// Agent HQ: approvals and agent activity from Supabase (secret key stays server-side).
Object.assign(exports, require('./hqServer.cjs').makeHq({
 db, ALPHA_UID, client, decrypt, CLIENT_ID, CLIENT_SECRET, ENCRYPTION_KEY,
}));

