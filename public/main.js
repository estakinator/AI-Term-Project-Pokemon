const API_BASE = 'https://pokeapi.co/api/v2/pokemon/';
const STORAGE_KEY = 'pokeparty-team-v1';

const searchInput = document.querySelector('#pokemon-search');
const searchResults = document.querySelector('#search-results');
const detailPanel = document.querySelector('#pokemon-detail');
const teamSlots = document.querySelector('#team-slots');
const teamCount = document.querySelector('#team-count');
const progressFill = document.querySelector('#progress-fill');
const clearButton = document.querySelector('#clear-team');
const teamMessage = document.querySelector('#team-message');

let catalog = [];
let team = loadTeam();
let searchTimer;
let activeRequest = 0;
let selectedPokemon = null;

function loadTeam() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        return Array.isArray(saved) ? saved.filter(pokemon => pokemon && Number.isInteger(pokemon.id)).slice(0, 6) : [];
    } catch {
        return [];
    }
}

function saveTeam() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(team));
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
    if (!response.ok) throw new Error('Could not load the Pokémon catalog.');
    const data = await response.json();
    catalog = data.results.map(item => {
        const id = Number(item.url.match(/\/pokemon\/(\d+)\/$/)?.[1]);
        return { name: item.name, id };
    }).filter(item => item.id > 0 && item.id <= 1025);
    return catalog;
}

function renderSearch(items) {
    if (!items.length) {
        searchResults.innerHTML = '<div class="no-results">No Pokémon found. Try another name or Pokédex number.</div>';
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
        searchResults.innerHTML = '<div class="empty-search"><span class="empty-search-icon">✳</span><strong>Start with a favorite.</strong><span>Search any Pokémon to see the details.</span></div>';
        return;
    }
    const requestId = ++activeRequest;
    searchResults.innerHTML = '<div class="loading">Searching the Pokédex…</div>';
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
    detailPanel.innerHTML = '<div class="loading">Fetching Pokémon details…</div>';
    try {
        const response = await fetch(`${API_BASE}${id}/`);
        if (!response.ok) throw new Error('Could not load this Pokémon.');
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
        <button class="add-button" type="button" ${inTeam || team.length >= 6 ? 'disabled' : ''}>${inTeam ? 'Already on your team' : team.length >= 6 ? 'Your team is full' : '＋ Add to team'}</button>`;
    detailPanel.querySelector('.add-button').addEventListener('click', () => addToTeam(pokemon));
}

function addToTeam(pokemon) {
    if (team.length >= 6 || team.some(member => member.id === pokemon.id)) return;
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
    team = team.filter(pokemon => pokemon.id !== id);
    saveTeam();
    renderTeam();
    if (selectedPokemon?.id === id) renderDetails(selectedPokemon);
}

function renderTeam() {
    teamCount.innerHTML = `${team.length} <span>/ 6</span>`;
    progressFill.style.width = `${team.length / 6 * 100}%`;
    clearButton.disabled = team.length === 0;
    teamMessage.textContent = team.length === 6 ? 'Looking like a champion team.' : team.length ? `${6 - team.length} more ${6 - team.length === 1 ? 'spot' : 'spots'} to fill.` : 'A team of six is waiting to happen.';
    const filled = team.map((pokemon, index) => `
        <div class="team-slot" role="button" tabindex="0" data-id="${pokemon.id}" aria-label="View ${titleCase(pokemon.name)} stats">
            <span class="slot-number">0${index + 1}</span>
            <img class="slot-image" src="${pokemon.image || artworkUrl(pokemon.id)}" alt="" onerror="this.src='https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pokemon.id}.png'">
            <span class="slot-name">${titleCase(pokemon.name)}</span>
            <span class="slot-meta">${(pokemon.types || []).map(type => type.slice(0, 3)).join(' / ')}</span>
            <button class="remove-button" type="button" data-id="${pokemon.id}" aria-label="Remove ${titleCase(pokemon.name)} from team">×</button>
        </div>`).join('');
    const empty = Array.from({ length: 6 - team.length }, (_, index) => `
        <div class="empty-slot"><span class="slot-number">0${team.length + index + 1}</span><span>Choose a Pokémon to fill this spot</span></div>`).join('');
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
    team = [];
    saveTeam();
    renderTeam();
    if (selectedPokemon) renderDetails(selectedPokemon);
});

renderTeam();
