// Public web client ID for the Google provider of mokha-b4646.
const googleWebClient='560076967747-k4u3e8vaa0p5anet0uv71rrt3sf6s3rk.apps.googleusercontent.com'
let suggestionStarted=false,suggestionActive=false
function homepageGuest(){
 return !user&&!firebaseSession?.auth.currentUser&&!page&&!joining&&!loginBusy&&!joinBusy&&
  selectedJob===null&&!modal.open&&!window.location?.hash
}
function cancelSuggestion(){
 if(!suggestionActive)return
 suggestionActive=false
 window.google?.accounts?.id?.cancel()
}
function suppressSuggestion(){
 suggestionStarted=true
 cancelSuggestion()
 window.google?.accounts?.id?.disableAutoSelect?.()
 try{sessionStorage.setItem('mokha:hideOneTap','1')}catch{}
}
function offerGoogle(){
 if(!homepageGuest()||suggestionStarted||!firebaseSession)return
 try{if(sessionStorage.getItem('mokha:hideOneTap'))return}catch{}
 suggestionStarted=true
 function display(){
  const provider=window.google?.accounts?.id
  if(!provider||!homepageGuest())return
  try{
   provider.initialize({client_id:googleWebClient,callback:acceptSuggestion,auto_select:false,
    cancel_on_tap_outside:true,use_fedcm_for_prompt:true,context:'signin'})
   suggestionActive=true
   provider.prompt()
  }catch{suggestionActive=false}
 }
 if(window.google?.accounts?.id)return display()
 const script=document.createElement('script')
 script.src='https://accounts.google.com/gsi/client'
 script.async=true
 script.onload=display
 document.head.appendChild(script)
}
async function acceptSuggestion(response){
 if(!response?.credential||!suggestionActive||!homepageGuest())return
 suggestionActive=false
 loginBusy=true
 const {auth,sdk}=firebaseSession
 try{
  const credential=sdk.GoogleAuthProvider.credential(response.credential)
  const result=await sdk.signInWithCredential(auth,credential)
  await finishGoogle(result,'Applicant')
 }catch{
  note('Could not finish Google sign-in. Select Sign in to try again.')
 }finally{loginBusy=false}
}
