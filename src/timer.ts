import { playSound } from './audio';
import { speak } from './voice';
import { TimerEngine } from './logic/timerEngine';

/** En enda timer åt gången (vilotimer eller HIIT). */
export const engine = new TimerEngine(playSound);
engine.onSay = speak;
