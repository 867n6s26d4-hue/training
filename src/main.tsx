import { render } from 'preact';
import { registerUpdates } from './update';
import { App } from './App';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import './styles.css';

registerUpdates();
render(<App />, document.getElementById('app')!);
