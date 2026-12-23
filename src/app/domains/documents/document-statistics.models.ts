import {textStatistics} from './writing-reward-tools.models';
import {WORKSHOP_TEXT_LIMIT,dialogueLayout,lexicalIndex,sentenceLengths} from './creative-workshop.models';
/** Reuse bounded local analyzers, never a project-wide scan or literary score. */
export function documentStatistics(text:string,readingWpm=220,audioWpm=150){
 const sample=text.slice(0,WORKSHOP_TEXT_LIMIT),base=textStatistics(sample),lexicon=lexicalIndex(sample,'',1),sentences=sentenceLengths(sample),dialogue=dialogueLayout(sample);
 const pace=(value:number,fallback:number)=>Number.isFinite(value)?Math.max(80,Math.min(600,value)):fallback;
 return {...base,sampleCodeUnits:sample.length,sourceCodeUnits:text.length,pages:Math.ceil(base.words/250),readingMinutes:Math.ceil(base.words/pace(readingWpm,220)),audioMinutes:Math.ceil(base.words/pace(audioWpm,150)),unique:lexicon.unique,frequent:lexicon.rows,sentences,dialogue,partial:text.length>sample.length||lexicon.partial||sentences.partial,characterCoverage:text.length?Math.round(sample.length/text.length*100):100};
}
export type DocumentStatistics=ReturnType<typeof documentStatistics>;
export function statisticsSummary(stats:DocumentStatistics):string{
 return [`Estadísticas locales del documento · ${stats.partial?'MUESTRA PARCIAL':'muestra completa bajo los límites declarados'}`,`Cobertura: ${stats.sampleCodeUnits}/${stats.sourceCodeUnits} unidades UTF-16; hasta 2.000 oraciones / 5.000 formas.`,`${stats.words} palabras · ${stats.characters} caracteres Unicode · ${stats.paragraphs} párrafos`,`${stats.pages} páginas estimadas a 250 palabras/página · ${stats.readingMinutes} min lectura · ${stats.audioMinutes} min voz`,`${stats.sentences.count} oraciones aproximadas · media ${stats.sentences.mean.toFixed(1)} palabras · ${stats.unique} formas ortográficas`,`${stats.dialogue.percent.toFixed(1)} % de líneas con raya/comillas iniciales (no porcentaje exacto de diálogo ni atribución)`,...stats.frequent.slice(0,10).map(([word,count])=>`${word}: ${count}`)].join('\n');
}
