const videoPlayer = document.getElementById("videoPlayer");
const placeholder = document.getElementById("playerPlaceholder");

const programmeType = document.getElementById("programmeType");
const programmeTypeText = document.getElementById("programmeTypeText");

const showTitle = document.getElementById("showTitle");
const episodeTitle = document.getElementById("episodeTitle");
const programmeDescription = document.getElementById("programmeDescription");

const upNext = document.getElementById("upNext");
const nextShow = document.getElementById("nextShow");
const nextEpisode = document.getElementById("nextEpisode");

const backToLive = document.getElementById("backToLive");

const scheduleNow = document.getElementById("scheduleNow");
const scheduleNext = document.getElementById("scheduleNext");

const API_URL =
    "https://justwatch-api.phil-roberts90.workers.dev/api/episodes";

const R2_URL =
    "https://pub-0c54462e81d94754bbee0244e9ff69d7.r2.dev/";


/* ==========================================
   DEL BOCA VISTA BROADCAST START
========================================== */

const CHANNEL_START =
    new Date("2026-09-21T20:00:00+01:00").getTime();


/* ==========================================
   MOVIE LIBRARY
========================================== */

const movies = {

    fellowship: {
        title: "The Lord of the Rings: The Fellowship of the Ring",
        subtitle: "Extended Edition · 2001",
        description: "The Fellowship of the Ring · Extended Edition",
        key: "Movies/LOTR/LOTR-Fellowship-Extended.mp4"
    },

    twotowers: {
        title: "The Lord of the Rings: The Two Towers",
        subtitle: "Extended Edition · 2002",
        description: "The Two Towers · Extended Edition",
        key: "Movies/LOTR/twotowers.mp4"
    },

    returnoftheking: {
        title: "The Lord of the Rings: The Return of the King",
        subtitle: "Extended Edition · 2003",
        description: "The Return of the King · Extended Edition",
        key: "Movies/LOTR/Return of the King.mp4"
    }

};


/* ==========================================
   TV SERIES LIBRARY
========================================== */

const tvSeries = {

    hp01: {
        title: "Harry Potter",
        season: 1,
        episode: 1,
        subtitle: "Season 1 · Episode 1",
        description: "Season 1 · Episode 1 · 720p · English",
        key: "tv/HarryPotter/HPS01E01_720p_English.mp4"
    },

    hp02: {
        title: "Harry Potter",
        season: 1,
        episode: 2,
        subtitle: "Season 1 · Episode 2",
        description: "Season 1 · Episode 2 · 720p · English",
        key: "tv/HarryPotter/HPS01E02_720p_English.mp4"
    }

};


let episodes = [];
let currentEpisode = 0;

let playerMode = "live";


/* ==========================================
   EPISODE LABEL
========================================== */

function episodeLabel(episode) {

    return (
        `S${String(episode.season).padStart(2, "0")} ` +
        `E${String(episode.episode).padStart(2, "0")} · ` +
        episode.title
    );

}


/* ==========================================
   R2 URL
========================================== */

function getR2URL(key) {

    return (
        R2_URL +
        key
            .split("/")
            .map(part => encodeURIComponent(part))
            .join("/")
    );

}


function getVideoURL(episode) {

    return getR2URL(episode.key);

}


/* ==========================================
   FIND WHAT SHOULD BE ON NOW
========================================== */

function getBroadcastPosition() {

    const totalRuntime = episodes.reduce(
        (total, episode) =>
            total + Number(episode.duration),
        0
    );

    if (!totalRuntime) {

        throw new Error(
            "Episode durations are missing."
        );

    }

    const elapsed = Math.max(
        0,
        (Date.now() - CHANNEL_START) / 1000
    );

    let position = elapsed % totalRuntime;

    for (let i = 0; i < episodes.length; i++) {

        const duration = Number(episodes[i].duration);

        if (position < duration) {

            return {
                index: i,
                time: position
            };

        }

        position -= duration;

    }

    return {
        index: 0,
        time: 0
    };

}


/* ==========================================
   UPDATE SCHEDULE
========================================== */

function updateSchedule(episode, nextEpisodeObject) {

    if (scheduleNow) {

        scheduleNow.textContent =
            episodeLabel(episode);

    }

    if (scheduleNext) {

        scheduleNext.textContent =
            episodeLabel(nextEpisodeObject);

    }

}


/* ==========================================
   LIVE UI
========================================== */

function showLiveUI(episode, nextEpisodeObject) {

    programmeType.classList.remove("movie-mode");

    programmeTypeText.textContent = "LIVE";

    showTitle.textContent = "Seinfeld";

    episodeTitle.textContent =
        episodeLabel(episode);

    programmeDescription.textContent =
        "You're watching the live channel.";

    nextShow.textContent = "Seinfeld";

    nextEpisode.textContent =
        episodeLabel(nextEpisodeObject);

    upNext.style.display = "";

    backToLive.hidden = true;

    updateSchedule(
        episode,
        nextEpisodeObject
    );

}


/* ==========================================
   LOAD CURRENT LIVE BROADCAST
========================================== */

function loadBroadcast(autoplay = false) {

    if (!episodes.length) {

        return;

    }

    playerMode = "live";

    const broadcast = getBroadcastPosition();

    currentEpisode = broadcast.index;

    const episode = episodes[currentEpisode];

    const nextIndex =
        (currentEpisode + 1) % episodes.length;

    const nextEpisodeObject = episodes[nextIndex];

    showLiveUI(
        episode,
        nextEpisodeObject
    );

    placeholder.style.display = "none";

    console.log(
        "Currently broadcasting:",
        episodeLabel(episode)
    );

    console.log(
        "Broadcast position:",
        Math.floor(broadcast.time),
        "seconds"
    );

    videoPlayer.src = getVideoURL(episode);

    videoPlayer.load();

    videoPlayer.addEventListener(
        "loadedmetadata",
        () => {

            if (playerMode !== "live") {

                return;

            }

            videoPlayer.currentTime = Math.min(
                broadcast.time,
                videoPlayer.duration
            );

            console.log(
                "Synced to:",
                Math.floor(broadcast.time),
                "seconds"
            );

            if (autoplay) {

                videoPlayer.play().catch(error => {

                    console.log(
                        "Autoplay prevented:",
                        error
                    );

                });

            }

        },
        { once: true }
    );

}


/* ==========================================
   PLAY MOVIE OR TV SERIES
========================================== */

function playMovie(movieID) {

    const movie =
        movies[movieID] || tvSeries[movieID];

    if (!movie) {

        console.error(
            "Movie not found:",
            movieID
        );

        return;

    }

    playerMode = "movie";

    programmeType.classList.add("movie-mode");

    programmeTypeText.textContent =
        tvSeries[movieID] ? "TV SERIES" : "MOVIE";

    showTitle.textContent = movie.title;

    episodeTitle.textContent = movie.subtitle;

    programmeDescription.textContent =
        movie.description;

    upNext.style.display = "none";

    backToLive.hidden = false;

    placeholder.style.display = "none";

    videoPlayer.src = getR2URL(movie.key);

    videoPlayer.load();

    videoPlayer.addEventListener(
        "loadedmetadata",
        () => {

            if (playerMode !== "movie") {

                return;

            }

            videoPlayer.currentTime = 0;

            videoPlayer.play().catch(error => {

                console.log(
                    "Movie autoplay prevented:",
                    error
                );

            });

        },
        { once: true }
    );

    document
        .getElementById("watch")
        .scrollIntoView({
            behavior: "smooth"
        });

}


/* ==========================================
   MOVIE BUTTONS
========================================== */

document
    .querySelectorAll(".movie-card[data-movie]")
    .forEach(button => {

        button.addEventListener("click", () => {

            playMovie(button.dataset.movie);

        });

    });


/* ==========================================
   SEINFELD CHANNEL BUTTON
========================================== */

document
    .getElementById("seinfeldChannel")
    .addEventListener("click", () => {

        loadBroadcast(true);

        document
            .getElementById("watch")
            .scrollIntoView({
                behavior: "smooth"
            });

    });


/* ==========================================
   BACK TO LIVE TV
========================================== */

backToLive.addEventListener("click", () => {

    loadBroadcast(true);

});


/* ==========================================
   VIDEO FINISHED
========================================== */

videoPlayer.addEventListener("ended", () => {

    if (playerMode === "movie") {

        return;

    }

    loadBroadcast(true);

});


/* ==========================================
   TV SERIES DROPDOWN SELECTORS
========================================== */

const hpSeason =
    document.getElementById("hpSeason");

const hpEpisode =
    document.getElementById("hpEpisode");

const hpWatch =
    document.getElementById("hpWatch");

const hpSeriesMeta =
    document.getElementById("hpSeriesMeta");


const hpEpisodes = Object.entries(tvSeries)
    .filter(([id, episode]) =>
        episode.title === "Harry Potter"
    );


/* ==========================================
   POPULATE SEASONS
========================================== */

function populateHPSeasons() {

    hpSeason.innerHTML = "";

    const seasons = [
        ...new Set(
            hpEpisodes.map(
                ([id, episode]) => episode.season
            )
        )
    ].sort((a, b) => a - b);

    seasons.forEach(season => {

        const option = document.createElement("option");

        option.value = season;

        option.textContent = `Season ${season}`;

        hpSeason.appendChild(option);

    });

    hpSeriesMeta.textContent =
        `${seasons.length} ${seasons.length === 1 ? "Season" : "Seasons"} · ` +
        `${hpEpisodes.length} ${hpEpisodes.length === 1 ? "Episode" : "Episodes"}`;

    hpSeason.disabled = seasons.length === 0;

    populateHPEpisodes();

}


/* ==========================================
   POPULATE EPISODES
========================================== */

function populateHPEpisodes() {

    hpEpisode.innerHTML = "";

    const selectedSeason = Number(hpSeason.value);

    const filteredEpisodes = hpEpisodes
        .filter(([id, episode]) =>
            episode.season === selectedSeason
        )
        .sort((a, b) =>
            a[1].episode - b[1].episode
        );

    filteredEpisodes.forEach(([id, episode]) => {

        const option = document.createElement("option");

        option.value = id;

        option.textContent =
            `Episode ${episode.episode}`;

        hpEpisode.appendChild(option);

    });

    hpEpisode.disabled =
        filteredEpisodes.length === 0;

    updateHPWatchButton();

}


/* ==========================================
   UPDATE WATCH BUTTON
========================================== */

function updateHPWatchButton() {

    const selectedEpisode =
        tvSeries[hpEpisode.value];

    hpWatch.disabled = !selectedEpisode;

    hpWatch.textContent = selectedEpisode
        ? `▶ Watch Episode ${selectedEpisode.episode}`
        : "No episodes available";

}


/* ==========================================
   SERIES EVENT LISTENERS
========================================== */

hpSeason.addEventListener(
    "change",
    populateHPEpisodes
);

hpEpisode.addEventListener(
    "change",
    updateHPWatchButton
);

hpWatch.addEventListener("click", () => {

    if (hpEpisode.value) {

        playMovie(hpEpisode.value);

    }

});


/* ==========================================
   LOAD SEINFELD LIBRARY
========================================== */

async function loadLibrary() {

    try {

        placeholder.style.display = "flex";

        placeholder.textContent =
            "Tuning into Del Boca Vista...";

        const response = await fetch(
            API_URL,
            {
                cache: "no-store"
            }
        );

        if (!response.ok) {

            throw new Error(
                `API returned ${response.status}`
            );

        }

        const data = await response.json();

        episodes = data.episodes;

        if (!episodes || episodes.length === 0) {

            throw new Error(
                "No episodes found."
            );

        }

        const missingDuration = episodes.find(
            episode =>
                !Number.isFinite(
                    Number(episode.duration)
                ) ||
                Number(episode.duration) <= 0
        );

        if (missingDuration) {

            throw new Error(
                `Missing duration for ${episodeLabel(missingDuration)}`
            );

        }

        console.log(
            `${episodes.length} episodes discovered`
        );

        console.log(
            "Episode schedule loaded instantly."
        );

        if (playerMode === "live") {

            loadBroadcast();

        } else {

            const broadcast = getBroadcastPosition();

            const nextIndex =
                (broadcast.index + 1) % episodes.length;

            updateSchedule(
                episodes[broadcast.index],
                episodes[nextIndex]
            );

        }

    }

    catch (error) {

        console.error(
            "Unable to start channel:",
            error
        );

        if (playerMode === "live") {

            placeholder.style.display = "flex";

            placeholder.textContent =
                "Unable to tune into Del Boca Vista.";

        }

    }

}


/* ==========================================
   START DEL BOCA VISTA
========================================== */

populateHPSeasons();

loadLibrary();
