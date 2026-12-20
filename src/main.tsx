import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import './styles.css';

registerSW({ immediate: true });
render(<App />, document.getElementById('app')!);
