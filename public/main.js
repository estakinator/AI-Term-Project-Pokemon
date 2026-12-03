import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { doc, getDoc, getFirestore, serverTimestamp, setDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const API_BASE = 'https://pokeapi.co/api/v2/pokemon/';

const searchInput = document.querySelector('#pokemon-search');
const searchResults = document.querySelector('#search-results');
const detailPanel = document.querySelector('#pokemon-detail');
const teamSlots = document.querySelector('#team-slots');
const teamCount = document.querySelector('#team-count');
const progressFill = document.querySelector('#progress-fill');
const clearButton = document.querySelector('#clear-team');
const teamMessage = document.querySelector('#team-message');
const accountLabel = document.querySelector('#account-label');
const accountLink = document.querySelector('#account-link');
const signOutButton = document.querySelector('#sign-out-button');
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let catalog = [];
let team = [];
let searchTimer;
let activeRequest = 0;
let selectedPokemon = null;
let currentUser = null;
let teamReady = false;
let ttsRequestId = 0;
let currentTtsAudio = null;
let hfAccessToken = '';
let cloudSaveQueue = Promise.resolve();

function loadTeam(key) {
    try {
        const saved = JSON.parse(localStorage.getItem(key) || '[]');
        return validateTeam(saved);
    } catch {
        return [];
    }
}

function validateTeam(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    return value.filter(pokemon => {
        if (!pokemon || !Number.isInteger(pokemon.id) || typeof pokemon.name !== 'string' || seen.has(pokemon.id)) return false;
        seen.add(pokemon.id);
        return true;
    }).slice(0, 6).map(pokemon => ({
        id: pokemon.id,
        name: pokemon.name,
        types: Array.isArray(pokemon.types) ? pokemon.types.filter(type => typeof type === 'string').slice(0, 2) : [],
        image: typeof pokemon.image === 'string' ? pokemon.image : artworkUrl(pokemon.id)
    }));
}

function saveTeam() {
    if (!currentUser) return;
    const localKey = `pokeparty-team-${currentUser.uid}`;
    try {
        localStorage.setItem(localKey, JSON.stringify(team));
    } catch (error) {
        console.error('Could not save the local team copy.', error);
    }
    if (currentUser) {
        const user = currentUser;
        const snapshot = team.map(member => ({ ...member }));
        cloudSaveQueue = cloudSaveQueue.then(() => setDoc(doc(db, 'users', user.uid), {
            team: snapshot,
            updatedAt: serverTimestamp()
        }, { merge: true })).then(() => {
            if (currentUser?.uid === user.uid) setAccountStatus(user.email || 'Account', 'cloud');
        }).catch(error => {
            console.error('Could not sync team to Firestore.', error);
            if (currentUser?.uid === user.uid) setAccountStatus('Sync paused', 'error');
        });
    }
}

function setAccountStatus(label, state = '') {
    accountLabel.textContent = label;
    accountLabel.dataset.state = state;
}

function titleCase(value) {
    return value.replace(/-/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

function artworkUrl(id) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

async function loadCatalog() {
    if (catalog.length) return catalog;
    const response = await fetch(`${API_BASE}?limit=2000`);
    if (!response.ok) throw new Error('Could not load the PokÃƒÂ©mon catalog.');
    const data = await response.json();
    catalog = data.results.map(item => {
        const id = Number(item.url.match(/\/pokemon\/(\d+)\/$/)?.[1]);
        return { name: item.name, id };
    }).filter(item => item.id > 0 && item.id <= 1025);
    return catalog;
}

function renderSearch(items) {
    searchResults.hidden = !items.length;
    if (!items.length) {
        searchResults.innerHTML = '<div class="no-results">No PokÃƒÂ©mon found. Try another name or PokÃƒÂ©dex number.</div>';
        return;
    }
    searchResults.innerHTML = `<div class="result-list">${items.map(pokemon => `
        <button class="result-card${selectedPokemon?.id === pokemon.id ? ' selected' : ''}" type="button" data-id="${pokemon.id}" aria-label="View ${titleCase(pokemon.name)} details">
            <img src="${artworkUrl(pokemon.id)}" alt="" loading="lazy" onerror="this.src='https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pokemon.id}.png'">
            <span>${titleCase(pokemon.name)}</span><small>#${String(pokemon.id).padStart(3, '0')}</small>
        </button>`).join('')}</div>`;
}

async function searchPokemon() {
    const query = searchInput.value.trim().toLowerCase();
    selectedPokemon = null;
    detailPanel.hidden = true;
    if (!query) {
        searchResults.hidden = true;
        searchResults.innerHTML = '<div class="empty-search"><span class="empty-search-icon">Ã¢Å“Â³</span><strong>Start with a favorite.</strong><span>Search any PokÃƒÂ©mon to see the details.</span></div>';
        return;
    }
    const requestId = ++activeRequest;
    searchResults.hidden = false;
    searchResults.innerHTML = '<div class="loading">Searching the PokÃƒÂ©dexÃ¢â‚¬Â¦</div>';
    try {
        const entries = await loadCatalog();
        if (requestId !== activeRequest) return;
        const matches = entries.filter(item => item.name.includes(query) || String(item.id) === query).slice(0, 12);
        renderSearch(matches);
    } catch (error) {
        if (requestId !== activeRequest) return;
        searchResults.innerHTML = `<div class="error-message">${error.message} Check your connection and try again.</div>`;
    }
}

async function showDetails(id) {
    const requestId = ++activeRequest;
    document.querySelectorAll('.result-card').forEach(card => card.classList.toggle('selected', Number(card.dataset.id) === id));
    detailPanel.hidden = false;
    detailPanel.innerHTML = '<div class="loading">Fetching PokÃƒÂ©mon detailsÃ¢â‚¬Â¦</div>';
    try {
        const response = await fetch(`${API_BASE}${id}/`);
        if (!response.ok) throw new Error('Could not load this PokÃƒÂ©mon.');
        const pokemon = await response.json();
        if (requestId !== activeRequest) return;
        selectedPokemon = pokemon;
        renderDetails(pokemon);
    } catch (error) {
        if (requestId !== activeRequest) return;
        detailPanel.innerHTML = `<div class="error-message">${error.message} Please try again.</div>`;
    }
}

function renderDetails(pokemon) {
    if (currentTtsAudio) {
        currentTtsAudio.pause();
        currentTtsAudio = null;
    }
    ttsRequestId += 1;
    const inTeam = team.some(member => member.id === pokemon.id);
    const types = pokemon.types.map(type => `<span class="type-pill type-${type.type.name}">${type.type.name}</span>`).join('');
    const statNames = { hp: 'HP', attack: 'Attack', defense: 'Defense', 'special-attack': 'Sp. atk', 'special-defense': 'Sp. def', speed: 'Speed' };
    const stats = pokemon.stats.slice(0, 6).map(stat => `<div class="stat"><span>${statNames[stat.stat.name] || titleCase(stat.stat.name)}</span><strong>${stat.base_stat}</strong></div>`).join('');
    const abilities = pokemon.abilities.map(item => titleCase(item.ability.name)).join(', ');
    detailPanel.innerHTML = `
        <div class="detail-main">
            <img src="${pokemon.sprites.other?.['official-artwork']?.front_default || artworkUrl(pokemon.id)}" alt="${titleCase(pokemon.name)}">
            <div class="detail-title"><small>NO. ${String(pokemon.id).padStart(3, '0')}</small><h3>${titleCase(pokemon.name)}</h3><div class="type-list">${types}</div></div>
        </div>
        <div class="detail-stats">${stats}</div>
        <p class="detail-abilities"><strong>Abilities</strong> &nbsp; ${abilities} &nbsp;·&nbsp; ${(pokemon.height / 10).toFixed(1)} m &nbsp;·&nbsp; ${(pokemon.weight / 10).toFixed(1)} kg</p>
        <section class="pokedex-info" aria-label="Pokédex information">
            <p class="eyebrow"><span>POKÉDEX ENTRY</span></p>
            <p class="pokedex-genus">Loading category…</p>
            <p class="pokedex-description" aria-live="polite">Loading English Pokédex entry…</p>
            <label class="hf-token-label" for="hf-access-token">Hugging Face token <span>(optional)</span></label>
            <input class="hf-token-input" id="hf-access-token" type="password" autocomplete="off" spellcheck="false" placeholder="hf_…" aria-describedby="hf-token-note">
            <p class="hf-token-note" id="hf-token-note">Use your Hugging Face access token for your available Space compute. It stays in this tab and is not saved.</p>
            <div class="pokedex-audio-controls">
                <button class="read-entry-button" type="button" disabled>Read entry aloud</button>
                <span class="pokedex-audio-status" role="status" aria-live="polite"></span>
            </div>
            <audio class="pokedex-audio" controls hidden></audio>
        </section>
        <button class="add-button" type="button" ${!teamReady || inTeam || team.length >= 6 ? 'disabled' : ''}>${!teamReady ? 'Loading your team…' : inTeam ? 'Already on your team' : team.length >= 6 ? 'Your team is full' : '＋ Add to team'}</button>`;

    const tokenInput = detailPanel.querySelector('.hf-token-input');
    tokenInput.value = hfAccessToken;
    tokenInput.addEventListener('input', () => {
        hfAccessToken = tokenInput.value;
    });

    const genusElement = detailPanel.querySelector('.pokedex-genus');
    const descriptionElement = detailPanel.querySelector('.pokedex-description');
    fetchPokemonDescription(pokemon).then(({ genus, description }) => {
        if (!detailPanel.contains(descriptionElement)) return;
        genusElement.textContent = genus ? `Category: ${genus}` : '';
        descriptionElement.textContent = description;
        detailPanel.querySelector('.read-entry-button').disabled = false;
    }).catch(error => {
        if (!detailPanel.contains(descriptionElement)) return;
        genusElement.textContent = '';
        descriptionElement.textContent = error.message || 'Could not load this Pokédex entry.';
        descriptionElement.dataset.type = 'error';
    });

    detailPanel.querySelector('.read-entry-button').addEventListener('click', () => {
        readPokedexEntry(pokemon, descriptionElement.textContent);
    });
    detailPanel.querySelector('.add-button').addEventListener('click', () => addToTeam(pokemon));
}
async function fetchPokemonDescription(pokemon) {
    const speciesUrl = pokemon.species?.url || `https://pokeapi.co/api/v2/pokemon-species/${pokemon.id}/`;
    const response = await fetch(speciesUrl);
    if (!response.ok) throw new Error('Could not load this PokÃ©monâ€™s PokÃ©dex information. Please try again.');
    const species = await response.json();
    const englishEntry = species.flavor_text_entries.find(item => item.language?.name === 'en');
    const englishGenus = species.genera.find(item => item.language?.name === 'en')?.genus || '';
    const description = englishEntry?.flavor_text || englishGenus;
    if (!description) throw new Error('No English PokÃ©dex entry was found for this PokÃ©mon.');
    return {
        genus: englishGenus,
        description: description.replace(/[\f\n\r]+/g, ' ').replace(/\s+/g, ' ').trim()
    };
}
function findAudioUrl(value) {
    if (typeof value === 'string') {
        if (/^(https?:|blob:|data:)/i.test(value)) return value;
        if (value.startsWith('/')) return `https://qwen-qwen3-tts.hf.space${value}`;
        return `https://qwen-qwen3-tts.hf.space/gradio_api/file=${encodeURIComponent(value)}`;
    }
    if (Array.isArray(value)) {
        for (const item of value) {
            const url = findAudioUrl(item);
            if (url) return url;
        }
        return '';
    }
    if (value && typeof value === 'object') {
        if (typeof value.url === 'string') return value.url;
        if (typeof value.path === 'string') return findAudioUrl(value.path);
        if (value.data) return findAudioUrl(value.data);
    }
    return '';
}

async function readPokedexEntry(pokemon, description) {
    const button = detailPanel.querySelector('.read-entry-button');
    const status = detailPanel.querySelector('.pokedex-audio-status');
    const audio = detailPanel.querySelector('.pokedex-audio');
    if (!button || !status || !audio || !description || description.startsWith('Loading')) return;

    const requestId = ++ttsRequestId;
    button.disabled = true;
    button.textContent = 'Generating professor voice…';
    status.textContent = '';
    delete status.dataset.type;
    audio.hidden = true;
    audio.pause();
    audio.removeAttribute('src');

    try {
        const { Client } = await import('https://cdn.jsdelivr.net/npm/@gradio/client@2.9.0/dist/index.min.js');
        const token = hfAccessToken.trim();
        const client = await Client.connect('Qwen/Qwen3-TTS', token ? { token } : {});
        const response = await client.predict('/generate_voice_design', {
            text: description,
            language: 'Auto',
            voice_description: 'Speak like a warm, enthusiastic Pokémon professor sharing a discovery with a young trainer. Use a friendly, curious, slightly theatrical academic tone, with clear enunciation and natural pauses.'
        });
        if (requestId !== ttsRequestId || !detailPanel.contains(audio)) return;
        const audioUrl = findAudioUrl(response.data);
        if (!audioUrl) throw new Error('The voice service did not return playable audio.');

        audio.src = audioUrl;
        audio.hidden = false;
        audio.load();
        currentTtsAudio = audio;
        status.textContent = 'Professor voice is ready.';
        try {
            await audio.play();
            status.textContent = 'Reading the Pokédex entry aloud.';
        } catch {
            status.textContent = 'Audio is ready. Press play to listen.';
        }
    } catch (error) {
        if (requestId !== ttsRequestId || !detailPanel.contains(status)) return;
        console.error('Could not generate Pokédex audio.', error);
        status.textContent = error.message || 'Could not create audio. Please try again.';
        status.dataset.type = 'error';
    } finally {
        if (requestId === ttsRequestId && detailPanel.contains(button)) {
            button.disabled = false;
            button.textContent = 'Read entry aloud';
        }
    }
}
function addToTeam(pokemon) {
    if (!teamReady || team.length >= 6 || team.some(member => member.id === pokemon.id)) return;
    team.push({
        id: pokemon.id,
        name: pokemon.name,
        types: pokemon.types.map(item => item.type.name),
        image: pokemon.sprites.other?.['official-artwork']?.front_default || artworkUrl(pokemon.id)
    });
    saveTeam();
    renderTeam();
    renderDetails(pokemon);
}

function removeFromTeam(id) {
    if (!teamReady) return;
    team = team.filter(pokemon => pokemon.id !== id);
    saveTeam();
    renderTeam();
    if (selectedPokemon?.id === id) renderDetails(selectedPokemon);
}

function renderTeam() {
    teamCount.innerHTML = `${team.length} <span>/ 6</span>`;
    progressFill.style.width = `${team.length / 6 * 100}%`;
    clearButton.disabled = !teamReady || team.length === 0;
    teamMessage.textContent = team.length === 6 ? 'Looking like a champion team.' : team.length ? `${6 - team.length} more ${6 - team.length === 1 ? 'spot' : 'spots'} to fill.` : 'A team of six is waiting to happen.';
    const filled = team.map((pokemon, index) => `
        <div class="team-slot" role="button" tabindex="0" data-id="${pokemon.id}" aria-label="View ${titleCase(pokemon.name)} stats">
            <span class="slot-number">0${index + 1}</span>
            <img class="slot-image" src="${pokemon.image || artworkUrl(pokemon.id)}" alt="" onerror="this.src='https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pokemon.id}.png'">
            <span class="slot-name">${titleCase(pokemon.name)}</span>
            <span class="slot-meta">${(pokemon.types || []).map(type => `<span class="type-pill type-${type}">${type}</span>`).join('')}</span>
            <button class="remove-button" type="button" data-id="${pokemon.id}" aria-label="Remove ${titleCase(pokemon.name)} from team">×</button>
        </div>`).join('');
    const empty = Array.from({ length: 6 - team.length }, (_, index) => `
        <div class="empty-slot"><span class="slot-number">0${team.length + index + 1}</span><span>Choose a PokÃƒÂ©mon to fill this spot</span></div>`).join('');
    teamSlots.innerHTML = filled + empty;
    teamSlots.querySelectorAll('.remove-button').forEach(button => button.addEventListener('click', event => {
        event.stopPropagation();
        removeFromTeam(Number(button.dataset.id));
    }));
    teamSlots.querySelectorAll('.team-slot').forEach(slot => {
        const openStats = () => showDetails(Number(slot.dataset.id));
        slot.addEventListener('click', event => {
            if (!event.target.closest('.remove-button')) openStats();
        });
        slot.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openStats();
            }
        });
    });
}

searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(searchPokemon, 180);
});
document.querySelector('#search-form').addEventListener('submit', event => event.preventDefault());
searchResults.addEventListener('click', event => {
    const card = event.target.closest('.result-card');
    if (card) showDetails(Number(card.dataset.id));
});
clearButton.addEventListener('click', () => {
    if (!teamReady) return;
    team = [];
    saveTeam();
    renderTeam();
    if (selectedPokemon) renderDetails(selectedPokemon);
});

signOutButton.addEventListener('click', async () => {
    signOutButton.disabled = true;
    try {
        await signOut(auth);
    } catch (error) {
        console.error('Could not sign out.', error);
        setAccountStatus('Sign out failed', 'error');
    } finally {
        signOutButton.disabled = false;
    }
});

onAuthStateChanged(auth, async user => {
    currentUser = user;
    if (!user) {
        teamReady = true;
        accountLink.hidden = false;
        signOutButton.hidden = true;
        setAccountStatus('Guest');
        team = [];
        renderTeam();
        if (selectedPokemon) renderDetails(selectedPokemon);
        return;
    }

    teamReady = false;
    team = [];
    renderTeam();
    if (selectedPokemon) renderDetails(selectedPokemon);
    accountLink.hidden = true;
    signOutButton.hidden = false;
    setAccountStatus('Syncing teamÃ¢â‚¬Â¦', 'syncing');
    try {
        const userTeamRef = doc(db, 'users', user.uid);
        const userTeamSnapshot = await getDoc(userTeamRef);
        if (currentUser?.uid !== user.uid) return;

        if (userTeamSnapshot.exists()) {
            team = validateTeam(userTeamSnapshot.data().team);
        } else {
            // A new account starts with an empty team; guest teams are never imported.
            team = [];
            await setDoc(userTeamRef, { team, updatedAt: serverTimestamp() });
        }
        if (currentUser?.uid !== user.uid) return;
        try {
            localStorage.setItem(`pokeparty-team-${user.uid}`, JSON.stringify(team));
        } catch (error) {
            console.error('Could not cache the account team locally.', error);
        }
        setAccountStatus(user.email || 'Account', 'cloud');
    } catch (error) {
        if (currentUser?.uid !== user.uid) return;
        console.error('Could not load team from Firestore.', error);
        team = loadTeam(`pokeparty-team-${user.uid}`);
        setAccountStatus('Offline team', 'error');
    }
    if (currentUser?.uid !== user.uid) return;
    teamReady = true;
    renderTeam();
    if (selectedPokemon) renderDetails(selectedPokemon);
});

renderTeam();
