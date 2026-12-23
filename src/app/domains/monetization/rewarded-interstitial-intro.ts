/** Every rewarded interstitial is voluntary, with an explicit skip path. */
export async function confirmRewardedInterstitial(placement:string):Promise<boolean>{
 const [{alertController},{defineCustomElement}]=await Promise.all([import('@ionic/core'),import('@ionic/core/components/ion-alert.js')]);
 defineCustomElement();
 const reward=placement==='ROULETTE_SPIN'?'un giro, una vez validado por el servidor':placement==='IMAGE_UPLOAD'?'desbloquear esta carga de imagen':placement==='REWARD_UNLOCK'?'avanzar un anuncio en el desbloqueo seleccionado':'obtener la recompensa indicada en esta pantalla';
 const intro=await alertController.create({header:'Anuncio con recompensa',message:`Puedes ver un anuncio para ${reward}. Si lo omites o no lo completas, podrás seguir usando Scriptoria sin recibir esa recompensa.`,buttons:[{text:'Omitir',role:'cancel'},{text:'Ver anuncio',role:'confirm'}]});
 await intro.present();return (await intro.onDidDismiss()).role==='confirm';
}
