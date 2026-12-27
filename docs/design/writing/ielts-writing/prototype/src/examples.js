// Original practice prompts, fictional data and sample feedback for the offline prototype.
export const examples = {
  1: [
    {
      title: '城市通勤方式的变化',
      prompt:
        'The bar chart shows the main means of travel to work used by commuters in the city of Westford in 2010 and 2020.\n\nSummarise the main features of the chart and make relevant comparisons.',
      chart: {
        title: 'Share of commuters by main travel mode',
        labels: ['Car', 'Bus', 'Rail', 'Bike'],
        series: [
          { name: '2010', values: [52, 28, 14, 6] },
          { name: '2020', values: [38, 24, 26, 12] },
        ],
        unit: '%',
      },
      essay: `The chart compares the percentages of people in Westford who travelled to work by car, bus, train or bicycle in two different years, 2010 and 2020. Each person is counted according to their main form of transport.

Overall, cars were the most popular choice in both years and bicycles were the least popular. There were also some changes in the use of public transport over the period.

In 2010, just over half of commuters drove to work. This figure fell from 52% to 38% in 2020, a drop of 14%. The proportion of people travelling by bus also went down, although the change was smaller. It stood at 28% in the first year and 24% in the second.

On the other hand, rail travel became more common. In 2010, only 14% of workers took the train, which was half the figure for buses. Ten years later, the percentage of rail passengers were 26%. Cycling also gained in popularity, with its share doubling from 6% to 12%.`,
      feedback: [
        {
          score: 6,
          quote: 'There were also some changes in the use of public transport over the period.',
          why: '概述写出了首尾排名，却漏掉了第二名易主。把两年的公交和铁路放在一起，能看出铁路从只有公交的一半到反超公交。',
          rewrite:
            'Rail overtook the bus as the second most common way to get to work, while the share of car commuters fell sharply.',
        },
        {
          score: 7,
          quote: 'On the other hand, rail travel became more common.',
          why: '前段写下降，这段转向增长，分组清楚。直接点明铁路与公交的差异，读者更容易跟上比较。',
          rewrite: 'While the bus lost ground, rail attracted a growing share of commuters.',
        },
        {
          score: 7,
          quote: 'a drop of 14%',
          why: '从 52% 降到 38%，相差 14 个百分点。百分比相减时要用 percentage points。',
          rewrite: 'a drop of 14 percentage points',
        },
        {
          score: 6,
          quote: 'Ten years later, the percentage of rail passengers were 26%.',
          why: '主语中心词是单数 percentage。可用 had risen to 交代截至 2020 年的变化，并明确统计对象是所有通勤者。',
          rewrite: 'Ten years later, the proportion of commuters travelling by rail had risen to 26%.',
        },
      ],
      priority: '在概述中补上排名变化，指出铁路超过公交，成为第二大通勤方式。',
    },
    {
      title: '不同年龄段的图书馆使用率',
      prompt:
        'The chart compares the percentages of residents in four age groups who visited a public library at least once a month in two towns in 2024.\n\nDescribe the main patterns and compare the figures where appropriate.',
      chart: {
        title: 'Monthly library visitors by age group',
        labels: ['16–24', '25–44', '45–64', '65+'],
        series: [
          { name: 'Oakton', values: [70, 42, 31, 46] },
          { name: 'Hillford', values: [58, 39, 36, 61] },
        ],
        unit: '%',
      },
      essay: `The bar chart gives information about how often people in Oakton and Hillford went to a public library in 2024. It shows the share of residents in each age group who made at least one visit a month.

Overall, the youngest residents in Oakton were the most regular visitors in the chart. People aged between 45 and 64 recorded the lowest percentage in both towns. This was probably because many of them worked full time.

In Oakton, 70% of people aged 16 to 24 used a library monthly, compared with 58% in Hillford. The difference was much smaller for the next group. Among those aged 25 to 44, the figures were 42% and 39% respectively.

The situation was different for older people. Among residents aged 45 to 64, the rate in Hillford was 36%, five percentage points higher than in Oakton. For the oldest group, the gap was even bigger. In Hillford, 61% of residents aged 65 or over visited a library each month, compared with 46% of the same age in Oakton.`,
      feedback: [
        {
          score: 6,
          quote: 'This was probably because many of them worked full time.',
          why: '图中没有就业信息，无法推断到馆率低的原因。这里更值得写的是两镇的最高值出现在不同年龄段。',
          rewrite:
            'The highest rate was recorded among the youngest residents in Oakton and the oldest residents in Hillford.',
        },
        {
          score: 7,
          quote: 'The situation was different for older people.',
          why: '按年龄分成两段便于对照。段首可以直接说明 45 岁以上哪个镇的比例更高。',
          rewrite: 'Hillford had higher attendance rates in both groups aged 45 and over.',
        },
        {
          score: 6,
          quote: 'were the most regular visitors in the chart',
          why: '图表只记录每月至少去一次的居民占比，不能判断谁去得最勤。用比例来描述更准确。',
          rewrite: 'had the highest proportion of monthly library users across all eight groups',
        },
        {
          score: 7,
          quote: 'compared with 46% of the same age in Oakton',
          why: '省略比较对象后，46% 指谁不够直观。补出 those，让两边都指向同一年龄段的居民。',
          rewrite: 'compared with 46% of those in the same age group in Oakton',
        },
      ],
      priority: '删掉图表无法支持的就业推测，改为比较两镇到馆率最高的年龄段。',
    },
  ],
  2: [
    {
      title: '到岗日该由谁决定？',
      prompt:
        'Some people believe that employers should set fixed days when all staff must work in the office. Others think employees should decide for themselves which days to work from home.\n\nDiscuss both views and give your own opinion.',
      essay: `Many companies now allow staff to divide their working week between home and the office. Some managers would like everyone to attend on the same days, while others prefer to leave the decision to each employee. I believe that workers should generally have control over their schedules.

There are good reasons for asking people to come in together. A new employee, for example, may find it difficult to ask a busy colleague for help over a video call. If the whole department spends Tuesday in the office, the newcomer can sit beside an experienced worker and watch how a difficult order is handled. A quick question can then become a useful lesson. Fixed days can also save companies a lot of money.

However, individual choice can make the working week easier to organise. A designer who needs several quiet hours to finish a drawing may prefer to stay home on a day when the office is crowded. A colleague working on the same project might need to visit a supplier that afternoon. In my previous job, our manager let us choose our own days and everyone was happier. We were also able to avoid the busiest trains on some mornings, which made the journey more comfortable.

In conclusion, a shared day in the office can be useful for training, but I would give employees the final say. A short weekly discussion about the work ahead would help each person decide where to work. This arrangement allow colleagues to meet when they need help and gives them more time to concentrate on individual tasks.`,
      feedback: [
        {
          score: 6,
          quote: 'Fixed days can also save companies a lot of money.',
          why: '新人培训的例子已经说明了同时到岗的价值。段末突然提出省钱，却没有说明节省哪项开支。沿用前面的例子，更容易把理由讲透。',
          rewrite:
            'When both people know they will be in on Tuesday, the new employee can save up questions and the mentor can set aside time to answer them.',
        },
        {
          score: 7,
          quote: 'In my previous job, our manager let us choose our own days and everyone was happier.',
          why: '从设计师的例子转到个人经历时，读者还不知道自主选择如何解决协作问题。补一个安排时间的细节，让两段观点形成呼应。',
          rewrite:
            'In my previous job, we compared our schedules on Monday so that anyone who needed a colleague’s advice could arrange to come in on the same day.',
        },
        {
          score: 7,
          quote: 'make the working week easier to organise',
          why: '这句话能表达大意。下文说的是根据任务选择地点，可以用 match 来提前点出这个具体优势。',
          rewrite: 'help employees match their working environment to the task at hand',
        },
        {
          score: 6,
          quote:
            'This arrangement allow colleagues to meet when they need help and gives them more time to concentrate on individual tasks.',
          why: '主语 arrangement 为单数，两个并列动词都要用第三人称单数形式。后半句的 gives 已经正确。',
          rewrite:
            'This arrangement allows colleagues to meet when they need help and gives them more time to concentrate on individual tasks.',
        },
      ],
      priority: '把第二段突然出现的“省钱”换成培训细节，让每个论点都有证据支撑。',
    },
    {
      title: '学校是否应该开设烹饪必修课？',
      prompt:
        'Some people think that all secondary school students should learn how to cook as part of the school curriculum.\n\nTo what extent do you agree or disagree?',
      essay: `When teenagers leave home for the first time, they often have to prepare meals on a limited budget. Some people believe that schools should teach every student how to cook before this happens. I agree that practical lessons would be valuable, provided that the course is short and affordable.

One benefit of learning to cook at school is that all students would get a chance to practise. Some parents work late and have little time to explain how to prepare a meal. Others prefer to do everything themselves because it is quicker. In a school kitchen, students could learn to use a knife safely and turn a few cheap ingredients into a filling lunch. These skills would be especially useful for young people who will soon be living on their own.

The main problem is that many schools have limited space and money. Building a kitchen for every class would be expensive, and a long cooking course would take time away from other subjects. Schools could offer a cooking club after lessons for anyone who is interested. Another possibility is to ask a local college to share its kitchen for a few mornings each term. This would give students experience of working with proper equipment and it would help schools to save money.

In conclusion, I support the idea of teaching basic cooking skills to every secondary school student. A small number of practical lessons would give teenagers the confidence to make simple meals. If schools shared their facilities, they will be able to offer these lessons without spending a large part of their budget on new kitchens.`,
      feedback: [
        {
          score: 6,
          quote: 'Schools could offer a cooking club after lessons for anyone who is interested.',
          why: '题目问是否应让所有学生学习。选修社团只能覆盖有兴趣的人，会削弱你支持必修的立场。可以说明怎样让每位学生都上到课。',
          rewrite:
            'Schools could divide each year group into small teams and give every team a turn in the kitchen during the school day.',
        },
        {
          score: 7,
          quote:
            'Another possibility is to ask a local college to share its kitchen for a few mornings each term.',
          why: '段首提出场地和经费两个问题。这里点明借用厨房解决的是场地不足，论证会更清楚。',
          rewrite:
            'Where a school has no kitchen of its own, a nearby college could lend its facilities for a few mornings each term.',
        },
        {
          score: 6,
          quote:
            'This would give students experience of working with proper equipment and it would help schools to save money.',
          why: 'proper equipment 和 save money 都比较笼统。把设备和省下的费用说具体，能更有力地回应成本问题。',
          rewrite:
            'Students could practise using ovens and hobs without each school having to buy and install them.',
        },
        {
          score: 7,
          quote:
            'If schools shared their facilities, they will be able to offer these lessons without spending a large part of their budget on new kitchens.',
          why: '这里是在设想一个可行方案。条件从句用了 shared，主句搭配 would 更一致。',
          rewrite:
            'If schools shared their facilities, they would be able to offer these lessons without spending a large part of their budget on new kitchens.',
        },
      ],
      priority: '让解决经费问题的办法仍能覆盖全体学生，避免把必修课写成兴趣社团。',
    },
  ],
};
