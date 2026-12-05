import './fonts.css';
import './app.css';
import './tags.css';
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
