const fetch = require('node-fetch');
const DiscordJS = require('discord.js');

const REQUEST_OPTIONS = {headers: {'User-Agent': 'ClumsyBot (Discord bot)'}, timeout: 10000};
const ERROR_MESSAGE = 'Oups, I couldn\'t get a picture. Try again later!';

async function get_json(url) {
    const res = await fetch(url, REQUEST_OPTIONS);
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return res.json();
}

// Reddit blocks the bot's direct requests, so posts come through meme-api.com (images only)
async function reddit(subreddits, allow_nsfw) {
    const results = await Promise.allSettled(subreddits.map(sub => get_json(`https://meme-api.com/gimme/${sub}/50`)));
    const posts = [];
    for (const result of results) {
        if (result.status === 'fulfilled') posts.push(...(result.value.memes || []));
        else console.error('Error in /random fetch:', result.reason.message);
    }
    const allowed = posts.filter(post => allow_nsfw || !post.nsfw);
    if (!allowed.length) return null;
    const post = allowed[Math.floor(Math.random() * allowed.length)];
    return {image: post.url, link: post.postLink, source: `r/${post.subreddit}`};
}

async function dog() {
    const json = await get_json('https://dog.ceo/api/breeds/image/random');
    return {image: json.message, link: json.message, source: 'dog.ceo'};
}

async function cat() {
    const json = await get_json('https://api.thecatapi.com/v1/images/search');
    return {image: json[0].url, link: json[0].url, source: 'TheCatAPI'};
}

module.exports = {
    test: false,
    data: new DiscordJS.SlashCommandBuilder()
        .setName('random')
        .setDescription('Send random shit')
        .setDMPermission(false)
        .addStringOption(option => option
            .setName('type')
            .setDescription('Type of shit to send')
            .setRequired(true)
            .addChoices(
                {name: 'meme', value: 'meme'},
                {name: 'dog', value: 'dog'},
                {name: 'cat', value: 'cat'},
                {name: 'rat', value: 'rat'})),
    async execute({interaction, options}) {
        try {
            await interaction.deferReply();
            const type = options[0].value;
            const allow_nsfw = interaction.channel?.nsfw === true;
            let picture = null;
            switch (type) {
                case 'meme': {picture = await reddit(['meme', 'cursedcomments'], allow_nsfw); break}
                case 'dog': {picture = await dog(); break}
                case 'cat': {picture = await cat(); break}
                case 'rat': {picture = await reddit(['rats', 'PetRats'], allow_nsfw); break}
            }
            if (!picture?.image) return await interaction.editReply(ERROR_MESSAGE);
            if (/\.gif$/i.test(picture.image)) return await interaction.editReply(picture.image);
            const embed = new DiscordJS.EmbedBuilder()
                .setColor(DiscordJS.Colors.Orange)
                .setTitle(`Here is a random ${type}`)
                .setURL(picture.link)
                .setImage(picture.image)
                .setFooter({text: picture.source});
            await interaction.editReply({embeds: [embed]});
        } catch (e) {
            console.error('Error in /random:', e);
            // Always answer: a deferred reply that is never edited stays on "is thinking..." forever
            await interaction.editReply(ERROR_MESSAGE).catch(() => {});
        }
    }
}
