const express = require('express');
const path = require('path');
const app = express(); 
const port = 3000;
const server = app.listen(port);
const io = require('socket.io')(server);
const lobbies = {};
const deck = {};

const card_mapping = {
    'contessa': 0,
    'duke': 1,
    'assassin': 2,
    'captain': 3,
    'ambassador': 4
}

// action_mapping
const blockable_mapping = {
    'aid': [1, 'Duke'],
    'captain-1': [4, 'Ambassador'],
    'captain-2': [3, 'Captain'],
    'assassin': [0, 'Contessa'],
}

app.use(express.static('public'));

app.get('/create', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'create.html'));
})

app.get('/join', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'join.html'));
})

io.on('connection', (socket) => {
    socket.on('createLobby', (username) => {
        const lobbyId = generateLobbyCode();
        const player = {
            username: username,
            socketId: socket.id,
            coins: 2,
            conflict: {action: null, opp: null, victim: null},
            cards: [],
            revealedCards: [],
            alive: true
        }

        // Instantiates lobby into lobby mapping
        if (!lobbies[lobbyId]) {
            lobbies[lobbyId] = {
                players: [player],
                turn_idx: 0,
                gameStart: false,
                players_passed: 0 // number of players who refrained from blocking
            };
            deck[lobbyId] = {cards : Array(5).fill().flatMap((_, i) => Array(3).fill(i))}; // Instantiates deck of cards
            shuffle(deck[lobbyId].cards);
        }
        if (username.length == 0) {
            socket.emit('error', 'Please Type A Name')
            return;
        }

        socket.join(lobbyId); // socket joins the lobby
        io.to(lobbyId).emit('updateTable', lobbies[lobbyId].players) // indication to update player menu
        socket.emit('lobbyCreated', lobbyId) // indication that lobby was created
    })

    socket.on('joinLobby', ({lobbyId, username}) => {
        const room = io.sockets.adapter.rooms.get(lobbyId); // checks if lobby exists
        const player = {
            username: username,
            socketId: socket.id,
            coins: 2,
            cards: [],
            revealedCards: [],
            conflict: {action: null, opp: null, victim: null},
            alive: true
        }

        if (!room || !lobbies[lobbyId]) { // If lobby exists
            socket.emit('error', 'Lobby Not Found');
            return;
        }
        if (lobbies[lobbyId].players.length + 1 > 6) { // If lobby is full
            socket.emit('error', 'Lobby Full');
            return;
        }
        if (lobbies[lobbyId].players.some(player => player.username === username.trim())) { // If username is taken
            socket.emit('error', 'Username Taken');
            return;
        }
        if (username.length == 0) {
            socket.emit('error', 'Please Type a Name');
            return;
        }
        if (lobbies[lobbyId].gameStart) {
            socket.emit('error', 'Game Has Already Started');
            return;
        }
    
        socket.join(lobbyId);

        /*
        Stores the socket.id with the username 
        so that it can be removed if user disconnects
        */
        lobbies[lobbyId].players.push(player);

        io.to(lobbyId).emit('updateTable', lobbies[lobbyId].players) // notify all sockets in library to update player list
        socket.emit('lobbyJoined', lobbyId);
    })

    socket.on('startGame', (id) => {
        if (lobbies[id].players.length < 2) {
            socket.emit('error', 'Not Enough Players!')
        } else {
            const players = lobbies[id].players;
            lobbies[id].gameStart = true;

            players.forEach(player => {
                const cards = deck[id].cards.splice(0, 2); // gets 2 different cards from deck

                player.cards = cards;
                io.to(player.socketId).emit('gameStarted', cards);
            })

            io.to(id).emit('showPlayingPlayer', players[lobbies[id].turn_idx]);
        }
    })

    socket.on('backToMenu', (id) => {
        const players = lobbies[id].players;

        for (let i = 0; i < players.length; i++) {
            if (players[i].socketId === socket.id) {
                players.splice(i, 1);
                io.to(id).emit('updateTable', lobbies[id].players);

                if (lobbies[id].players.length === 0) {
                    delete lobbies[id];
                } else if (i === 0) {
                    io.to(players[0].socketId).emit('enableStart');
                }
            }
        }
    })

    socket.on('disconnect', () => {
        for (const lobbyId in lobbies) {
            const players = lobbies[lobbyId].players;

            for (let i = players.length - 1; i >= 0; i--) {
                if (players[i].socketId === socket.id) { // If the disconnected socketID equals the socketID stored in lobbies
                    players.splice(i, 1);
                    const winner = checkVictory(lobbyId);
                    io.to(lobbyId).emit('updateTable', lobbies[lobbyId].players);

                    if (winner && lobbies[lobbyId].gameStart) {
                        io.to(lobbyId).emit("gameOver", winner.username);
                    }
                    if (lobbies[lobbyId].players.length === 0) {
                        delete lobbies[lobbyId]; // clean up empty lobby
                    } else if (i === 0) {
                        io.to(players[0].socketId).emit('enableStart');
                    }
                    break;
                }
            }
        }
    });

    /* PLAYER ACTIONS */
    socket.on('income', async (id) => {
        const players = lobbies[id].players;
        const curr_player = players[lobbies[id].turn_idx];
        const coins = curr_player.coins += 1;
        
        io.to(socket.id).emit('updateCoins', coins);
        io.to(id).emit('updateNotify', `${curr_player.username} chose income`);
        io.to(id).emit('updateTable', players);
        next_turn(id);
        await sleep(2000);
        io.to(id).emit('showPlayingPlayer', players[lobbies[id].turn_idx]);
            
        
    })

    socket.on('aid', (id) => {
        const players = lobbies[id].players;
        const curr_player = players[lobbies[id].turn_idx];

        io.to(id).emit('promptBlock', ({curr_player, action: 1, 
            msg: `${curr_player.username} chose foreign aid`}));
    })

    socket.on('coup', async ({id, username}) => {
        const players = lobbies[id].players;
        const curr_player = players[lobbies[id].turn_idx];
        let selected_player = null;

        for (let i = 0; i < players.length; i++) {
            if (players[i].username === username) {
                selected_player = players[i];
            }
        }

        // player can't coup themselves
        if (curr_player === selected_player) {
            io.to(curr_player.socketId).emit('enableButtons')
            return
        }

        if (curr_player.coins >= 7 && selected_player.alive) {
            curr_player.coins -= 7;
            removeCard(id, selected_player);
        } else {
            io.to(curr_player.socketId).emit('enableButtons')
            return;
        }

        io.to(socket.id).emit('updateCoins', curr_player.coins);
        io.to(id).emit('updateNotify', `${curr_player.username} couped ${username}`);
        io.to(id).emit('updateTable', lobbies[id].players);
        next_turn(id);
        await sleep(2000);
        io.to(id).emit('showPlayingPlayer', lobbies[id].players[lobbies[id].turn_idx]);
    })

    socket.on('duke', (id) => {
        const players = lobbies[id].players;
        const curr_player = players[lobbies[id].turn_idx];

        io.to(id).emit('promptBlock', ({curr_player, action: 2, msg: `${curr_player.username} chose Duke`}));
    })

    socket.on('assassin', ({id, username}) => {
        const players = lobbies[id].players;
        const curr_player = players[lobbies[id].turn_idx];
        let selected_player = null;

        for (let i = 0; i < players.length; i++) {
            if (players[i].username === username) {
                selected_player = players[i];
                curr_player.conflict.victim = players[i];
            }
        }

        // player can't coup themselves
        if (curr_player === selected_player) {
            io.to(curr_player.socketId).emit('enableButtons');
            return;
        }
        if (curr_player.coins >= 3 && selected_player.alive) {
            curr_player.coins -= 3;
            io.to(socket.id).emit('updateCoins', curr_player.coins);
            io.to(id).emit('promptBlock', ({curr_player, action: 3, 
                msg: `${curr_player.username} chose Assassin on ${username}`}));
        } else {
            io.to(curr_player.socketId).emit('enableButtons')
        }
    })

    socket.on('captain', ({id, username}) => {
        const players = lobbies[id].players;
        const curr_player = players[lobbies[id].turn_idx];
        let selected_player = null;

        for (let i = 0; i < players.length; i++) {
            if (players[i].username === username) {
                selected_player = curr_player.conflict.victim = players[i];
            }
        }

        // player can't select themselves or penniless players
        if (curr_player === selected_player || selected_player.coins === 0) {
            io.to(curr_player.socketId).emit('enableButtons');
            return;
        }

        io.to(id).emit('promptBlock', ({curr_player, action: 4, 
            msg: `${curr_player.username} chose Captain on ${username}`}));
    })

    socket.on('ambassador', (id) => {
        const players = lobbies[id].players;
        const curr_player = players[lobbies[id].turn_idx];

        io.to(id).emit('promptBlock', ({curr_player, action: 5, 
            msg: `${curr_player.username} chose Ambassador`}));
    })

    /* PLAYER INTERACTIONS */
    socket.on('challenged', async ({id, challenger_id, action}) => {
        const players = lobbies[id].players;
        const curr_player = players[lobbies[id].turn_idx];
        let challenger = null;

        lobbies[id].players_passed = 0;
        io.to(id).emit('hideButtons');
        curr_player.conflict.action = action;

        for (let i = 0; i < players.length; i++) {
            if (players[i].socketId === challenger_id) {
                challenger = players[i];
                curr_player.conflict.opp = players[i];
            }
        }

        io.to(id).emit('updateNotify', `${challenger.username} challenged ${curr_player.username}`);
        await sleep(2000);
        resolveChallenge(id)
    })

    socket.on('blocked', ({id, blocking_player_id, action}) => {
        const players = lobbies[id].players;
        const blocked_player = lobbies[id].players[lobbies[id].turn_idx];
        let blocker = null;

        lobbies[id].players_passed = 0; // Num is reset since a player blocked instead of passed
        io.to(id).emit('hideButtons'); // hides pass/block to all players
        blocked_player.conflict.action = action;

        for (let i = 0; i < players.length; i++) {
            if (players[i].socketId === blocking_player_id) {
                blocker = blocked_player.conflict.opp = players[i];
            }
        }

        const card_name = blockable_mapping[action][1];
        let msg = `${blocker.username} blocked ${blocked_player.username} with ${card_name}`;

        io.to(id).emit('blockResponse', ({blocked_player, msg}));
    })

    socket.on('passed', ({id, action}) => {
        lobbies[id].players_passed += 1;
        player = lobbies[id].players[lobbies[id].turn_idx];
        player.conflict.action = action;
        io.to(socket.id).emit('hideButtons');

        // If all players passed
        if (lobbies[id].players_passed === lobbies[id].players.length - 1) {
            lobbies[id].players_passed = 0;
            finishBlockedTurn(id, lobbies[id].players[lobbies[id].turn_idx], 'All Players Passed');
        }
    })

    socket.on('cardsChosen', ({id, chosenCards}) => {
        const players = lobbies[id].players;

        for (let i = 0; i < players.length; i++) {
            if (players[i].socketId === socket.id) {
                players[i].cards = chosenCards;
            }
        }

        lobbies[id].players[lobbies[id].turn_idx].conflict = {action: null, opp: null, victim: null};
        next_turn(id);
        io.to(id).emit('updateTable', lobbies[id].players);
        io.to(id).emit('showPlayingPlayer', lobbies[id].players[lobbies[id].turn_idx]);
    })

    socket.on('resolveBlock', ({id, passed}) => {
        const players = lobbies[id].players;
        let challenged_player = players[lobbies[id].turn_idx];
        let challenger = challenged_player.conflict.opp;

        if (!passed) {
            val = blockable_mapping[challenged_player.conflict.action];
            
            if (challenger.cards.includes(val[0])) {
                replaceCard(id, val[0], challenger);
                removeCard(id, challenged_player);
                finishBlockedTurn(id, null, `${challenger.username} had a ${val[1]}`);
            } else {
                removeCard(id, challenger);
                finishBlockedTurn(id, challenged_player, `${challenger.username} had no ${val[1]}`);
            }
        } else {
            finishBlockedTurn(id, null, `${challenged_player.username} passed`);
        }
    })

    socket.on('resetLobby', (id) => {
        const players = lobbies[id].players

        players.forEach(player => {
            player.coins = 2;
            player.cards = [];
            player.conflict = {action: null, opp: null, victim: null};
            player.revealedCards = [];
            player.alive = true;
        })
    
        lobbies[id].turn_idx = 0;
        lobbies[id].gameStart = false;
        lobbies[id].players_passed = 0;
        io.to(id).emit('updateTable', players);
    })
})

// Functions
function generateLobbyCode() {
    return Math.random().toString(36).substr(2, 5).toUpperCase();
}

function next_turn(id) {
    lobbies[id].turn_idx = (lobbies[id].turn_idx + 1) % lobbies[id].players.length

    // checks if playing player is alive, if not it increments again
    while (!lobbies[id].players[lobbies[id].turn_idx].alive) { 
        lobbies[id].turn_idx = (lobbies[id].turn_idx + 1) % lobbies[id].players.length
    }
}

function checkVictory(id) {
    const players = lobbies[id].players;
    let living_player = null;
    let alive = 0;

    players.forEach(player => {
        if (player.alive) {
            living_player = player;
            alive += 1;
        }
    })

    if (alive === 1) {
        return living_player;
    } else {
        return null;
    }
}

function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1)); 
        [array[i], array[j]] = [array[j], array[i]]; 
    }
}

function removeCard(id, player) {
    const removedCard = player.cards.splice(Math.floor(Math.random() * player.cards.length), 1)[0];

    if (player.cards.length === 0) {
        player.alive = false;
        io.to(player.socketId).emit('playerDown', player);

        const winner = checkVictory(id);
        if (winner) {
            io.to(id).emit('gameOver', winner.username);
        }
    }

    player.revealedCards.push(removedCard);
    io.to(id).emit('updateCards', ({player, replacedCard: -1, removedCard}));
}

function replaceCard(id, card, player) {
    replacement = deck[id].cards.splice(0, 1)[0];
    player.cards.splice(player.cards.indexOf(card), 1);
    player.cards.push(replacement);
    deck[id].cards.push(card);
    shuffle(deck[id].cards);

    io.to(id).emit('updateCards', ({player, replacedCard: card, removedCard: -1}));
}

function resolveChallenge(id) {
    const players = lobbies[id].players;
    let challenged_player = players[lobbies[id].turn_idx];
    let challenger = challenged_player.conflict.opp;

    card_num = card_mapping[challenged_player.conflict.action];
    card_name = challenged_player.conflict.action[0].toUpperCase() + challenged_player.conflict.action.slice(1);

    if (challenged_player.cards.includes(card_num)) {
        replaceCard(id, card_num, challenged_player);
        removeCard(id, challenger);
        finishBlockedTurn(id, challenged_player, `${challenged_player.username} had a ${card_name}`);
    } else {
        removeCard(id, challenged_player);
        finishBlockedTurn(id, null, `${challenged_player.username} had no ${card_name}`);
    }
}

async function finishBlockedTurn(id, curr_player, msg) {
    if (curr_player) {
        switch (curr_player.conflict.action) {
            case 'aid':
                curr_player.coins += 2;
                break;
            case 'duke':
                curr_player.coins += 3;
                break;
            case 'assassin':
                removeCard(id, curr_player.conflict.victim);
                break;
            case 'captain':
            case 'captain-1':
            case 'captain-2':
                const selected_player = curr_player.conflict.victim;

                if (selected_player.coins === 1) {
                    selected_player.coins = 0;
                    curr_player.coins += 1;
                } else {
                    selected_player.coins -= 2;
                    curr_player.coins += 2;
                }
                io.to(selected_player.socketId).emit('updateCoins', selected_player.coins);
                break;
            case 'ambassador':
                const deck_cards = deck[id].cards.splice(0, 2);
                io.to(id).emit('updateNotify', msg);
                io.to(curr_player.socketId).emit('chooseCards', ({cards: curr_player.cards, deck_cards}));
                return;
        }
        io.to(curr_player.socketId).emit('updateCoins', curr_player.coins);
    }

    // Resets the players conflict to prevent infinite loop
    // ex: player1 → conflict → opp → player2 -> conflict -> opp -> player1
    lobbies[id].players[lobbies[id].turn_idx].conflict = {action: null, opp: null, victim: null};
    next_turn(id);
    io.to(id).emit('updateNotify', msg);
    io.to(id).emit('updateTable', lobbies[id].players);
    await sleep(2000);
    io.to(id).emit('showPlayingPlayer', lobbies[id].players[lobbies[id].turn_idx]);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}