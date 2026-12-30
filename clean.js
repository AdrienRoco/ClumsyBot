require('dotenv').config({ path: './config/.env' });
const DiscordJS = require('discord.js');

const rest = new DiscordJS.REST({ version: '10' }).setToken(process.env.TOKEN);
const client = new DiscordJS.Client({ intents: 3276799 });
// Optional: unset or empty means no test servers
const guild_test_ids = (process.env.TEST_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

client.on('ready', async () => {
    console.info(`${client.user.username} here! Starting cleaning`)
// for guild-based commands
    for (const id of guild_test_ids) {
        await rest.put(DiscordJS.Routes.applicationGuildCommands(client.user.id, id), { body: [] })
            .then(() => console.log(`Successfully deleted all ${id} commands`))
            .catch(console.error);
    }

// for global commands
    await rest.put(DiscordJS.Routes.applicationCommands(client.user.id), { body: [] })
        .then(() => console.log('Successfully deleted application commands'))
        .catch(console.error);

    console.log('Cleaning done');
    process.exit(0);
})


client.login(process.env.TOKEN)