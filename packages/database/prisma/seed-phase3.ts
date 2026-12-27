import { ChatChannelType, PostVisibility, PrismaClient } from '@prisma/client';

export async function seedPhase3Data(prisma: PrismaClient) {
  console.log('Seeding Phase 3 social feed, polls, chat messages & notifications...');

  const users = await prisma.user.findMany();
  const userByUsername = new Map(users.map((u) => [u.username, u]));

  const arjun = userByUsername.get('arjun_csk');
  const priya = userByUsername.get('priya_mi');
  const kabir = userByUsername.get('kabir_rcb');
  const meera = userByUsername.get('meera_kkr');
  const rohan = userByUsername.get('rohan_srh');
  if (!arjun || !priya || !kabir || !meera || !rohan) return;

  const liveMatch = await prisma.match.findFirst({ where: { matchNumber: 4 } });
  const chaiRoom = await prisma.room.findUnique({ where: { slug: 'chai-and-cricket-club' } });
  const hostelRoom = await prisma.room.findUnique({ where: { slug: 'hostel-block-b-xi' } });

  // Avoid duplicate social seed rows if already seeded
  const existingPostCount = await prisma.post.count();
  if (existingPostCount === 0) {
    const p1 = await prisma.post.create({
      data: {
        authorId: arjun.id,
        matchId: liveMatch?.id ?? null,
        visibility: PostVisibility.PUBLIC,
        content: 'Wankhede dew is kicking in early tonight! @priya_mi are you still backing MI defending under 190? #MIvsRCB #IPL2027',
        hashtags: ['mivsrcb', 'ipl2027'],
        mentions: ['priya_mi'],
      },
    });
    const c1 = await prisma.postComment.create({
      data: {
        postId: p1.id,
        authorId: priya.id,
        content: 'As long as Bumrah has 2 overs left at the death, always! #BoomBoom',
      },
    });
    await prisma.postComment.create({
      data: {
        postId: p1.id,
        authorId: kabir.id,
        parentId: c1.id,
        content: 'Kohli chasing at Wankhede says otherwise tonight 👀',
      },
    });
    await prisma.postReaction.createMany({
      data: [
        { postId: p1.id, userId: priya.id, emoji: '🔥' },
        { postId: p1.id, userId: kabir.id, emoji: '🔥' },
        { postId: p1.id, userId: meera.id, emoji: '😂' },
      ],
      skipDuplicates: true,
    });

    // Public Poll Post
    const pollPost = await prisma.post.create({
      data: {
        authorId: priya.id,
        matchId: liveMatch?.id ?? null,
        visibility: PostVisibility.PUBLIC,
        content: 'Quick toss debate before the chase starts — who closes out the 20th over best? #DeathBowling #IPL2027',
        hashtags: ['deathbowling', 'ipl2027'],
        poll: {
          create: {
            question: 'Best death-overs bowler this season?',
            options: {
              create: [
                { label: 'Jasprit Bumrah' },
                { label: 'Matheesha Pathirana' },
                { label: 'Josh Hazlewood' },
                { label: 'Pat Cummins' },
              ],
            },
          },
        },
      },
      include: { poll: { include: { options: true } } },
    });
    if (pollPost.poll) {
      const opts = pollPost.poll.options;
      await prisma.pollVote.createMany({
        data: [
          { pollId: pollPost.poll.id, optionId: opts[0]!.id, userId: priya.id },
          { pollId: pollPost.poll.id, optionId: opts[1]!.id, userId: arjun.id },
          { pollId: pollPost.poll.id, optionId: opts[0]!.id, userId: meera.id },
          { pollId: pollPost.poll.id, optionId: opts[2]!.id, userId: kabir.id },
        ],
        skipDuplicates: true,
      });
    }

    // Public Community Post
    await prisma.post.create({
      data: {
        authorId: meera.id,
        roomId: chaiRoom?.id ?? null,
        visibility: PostVisibility.PUBLIC,
        content: 'Mystery spin at Eden Gardens is still the ultimate fantasy spoiler. Who locked Varun early? #KKR #CricketTwitter',
        hashtags: ['kkr', 'crickettwitter'],
      },
    });

    // PRIVATE room post — MUST NEVER appear in public / community feeds
    if (hostelRoom) {
      await prisma.post.create({
        data: {
          authorId: kabir.id,
          roomId: hostelRoom.id,
          visibility: PostVisibility.ROOM,
          content: '[Private Hostel Block B] Whoever misses Match #5 toss lock owes samosas for the corridor!',
          hashtags: ['hostelrules'],
        },
      });
    }
  }

  // Seed chat messages in Chai Club & Live Match #4 thread
  if (chaiRoom) {
    const ch = await prisma.chatChannel.findFirst({ where: { type: ChatChannelType.ROOM, roomId: chaiRoom.id } });
    if (ch && (await prisma.chatMessage.count({ where: { channelId: ch.id } })) <= 1) {
      const m1 = await prisma.chatMessage.create({
        data: { channelId: ch.id, senderId: priya.id, body: 'SKY looking fluent tonight! Already 62 off 34.' },
      });
      await prisma.chatMessage.create({
        data: { channelId: ch.id, senderId: kabir.id, replyToId: m1.id, body: 'Fair play, but dew makes 195 chasable here.' },
      });
      await prisma.chatMessage.create({
        data: { channelId: ch.id, senderId: meera.id, body: 'Just locked my GT vs LSG picks early before I forget tomorrow!' },
      });
      await prisma.messageReaction.create({
        data: { messageId: m1.id, userId: arjun.id, emoji: '🔥' },
      });
    }
  }

  if (liveMatch) {
    const mCh = await prisma.chatChannel.findFirst({ where: { type: ChatChannelType.MATCH, matchId: liveMatch.id } });
    if (mCh && (await prisma.chatMessage.count({ where: { channelId: mCh.id } })) === 0) {
      await prisma.chatMessage.createMany({
        data: [
          { channelId: mCh.id, senderId: rohan.id, body: 'That cover drive from Rohit sounded crisp even on muted stream!' },
          { channelId: mCh.id, senderId: arjun.id, body: 'MI at 164/4 in 16.2 — predicting 208 finish.' },
          { channelId: mCh.id, senderId: kabir.id, body: 'Hazlewood holding it together well in the middle overs.' },
        ],
      });
    }
  }

  // Seed starter notifications
  if ((await prisma.notification.count({ where: { userId: arjun.id } })) === 0) {
    await prisma.notification.createMany({
      data: [
        {
          userId: arjun.id,
          type: 'PREDICTION_SETTLED',
          title: 'Match #1 settled: +30 pts',
          body: 'You nailed CSK to win (+10) and Ruturaj Gaikwad as POTM (+20)!',
          linkUrl: '/leaderboards',
        },
        {
          userId: arjun.id,
          type: 'SOCIAL_MENTION',
          title: '@arjun_csk — Live banter heating up',
          body: 'Priya replied to your MI vs RCB thread.',
          linkUrl: '/feed',
        },
      ],
    });
  }

  if ((await prisma.notification.count({ where: { userId: priya.id } })) === 0) {
    await prisma.notification.create({
      data: {
        userId: priya.id,
        type: 'SOCIAL_MENTION',
        title: '@arjun_csk mentioned you',
        body: 'Wankhede dew is kicking in early tonight! Are you still backing MI?',
        linkUrl: '/feed',
      },
    });
  }

  console.log('Phase 3 seed completed cleanly.');
}
